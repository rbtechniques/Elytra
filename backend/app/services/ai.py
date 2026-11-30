"""AI provider abstraction: chat completions + embeddings.

Provider-independent interface; swap OpenAI / Anthropic / local without
touching the rest of the app. The 'none' provider returns canned
responses for offline development.
"""

from __future__ import annotations

import json
import os
from abc import ABC, abstractmethod
from typing import Any

import httpx

from app.core.config import get_settings


class AIProvider(ABC):
    @abstractmethod
    async def chat(
        self,
        messages: list[dict[str, str]],
        model: str,
        temperature: float = 0.3,
        max_tokens: int = 2000,
    ) -> tuple[str, dict[str, int]]:
        """Return (content, usage_dict) where usage has prompt_tokens, completion_tokens."""
        ...

    @abstractmethod
    async def embedding(self, text: str, model: str) -> tuple[list[float], dict[str, int]]:
        """Return (vector, usage_dict) where usage has prompt_tokens, completion_tokens."""
        ...


class NoneProvider(AIProvider):
    """Offline stub — deterministic pseudo-responses for dev."""

    async def chat(
        self,
        messages: list[dict[str, str]],
        model: str,
        temperature: float = 0.3,
        max_tokens: int = 2000,
    ) -> tuple[str, dict[str, int]]:
        # Find the last user message.
        user_content = next(
            (m["content"] for m in reversed(messages) if m["role"] == "user"), ""
        )

        # If context was provided, acknowledge it.
        has_context = any(m["role"] == "system" and "context" in m.get("content", "").lower() for m in messages)

        if has_context:
            response = (
                f"[Dev mode] Based on your documents, here's what I found regarding: "
                f"\"{user_content[:100]}\"\n\n"
                "This is a placeholder response. Configure an AI provider in .env to get real answers."
            )
        else:
            response = (
                f"[Dev mode] You asked: \"{user_content[:100]}\"\n\n"
                "No document context was provided. Upload documents and ask again, "
                "or set AI_PROVIDER=openai with a valid API key in .env."
            )

        # Rough token estimates.
        prompt_tokens = sum(len(m["content"].split()) for m in messages) * 1.3
        completion_tokens = len(response.split()) * 1.3
        return response, {"prompt_tokens": int(prompt_tokens), "completion_tokens": int(completion_tokens)}

    async def embedding(self, text: str, model: str) -> tuple[list[float], dict[str, int]]:
        import hashlib

        digest = hashlib.sha256(text.encode()).digest()
        vector = [(b - 127.5) / 127.5 for b in digest] * 12  # 384-dim
        # Hash stub: no real provider call, so estimate tokens the same way
        # chat does (word-count x 1.3) to keep usage non-zero in dev.
        usage = {"prompt_tokens": int(len(text.split()) * 1.3), "completion_tokens": 0}
        return vector, usage


class OpenAIProvider(AIProvider):
    def __init__(self, api_key: str, base_url: str | None = None):
        self.api_key = api_key
        self.base_url = base_url or "https://api.openai.com/v1"
        self.client = httpx.AsyncClient(timeout=60.0)

    async def chat(
        self,
        messages: list[dict[str, str]],
        model: str,
        temperature: float = 0.3,
        max_tokens: int = 2000,
    ) -> tuple[str, dict[str, int]]:
        resp = await self.client.post(
            f"{self.base_url}/chat/completions",
            headers={"Authorization": f"Bearer {self.api_key}"},
            json={
                "model": model,
                "messages": messages,
                "temperature": temperature,
                "max_tokens": max_tokens,
            },
        )
        if resp.status_code >= 400:
            # Surface the provider's error body — a bare status code (e.g. a
            # 400 from Google's OpenAI-compat endpoint) is useless without it.
            raise RuntimeError(
                f"AI chat request failed: {resp.status_code} {resp.text[:500]}"
            )
        data = resp.json()
        content = data["choices"][0]["message"]["content"]
        usage = data.get("usage", {})
        return content, {
            "prompt_tokens": usage.get("prompt_tokens", 0),
            "completion_tokens": usage.get("completion_tokens", 0),
        }

    async def embedding(self, text: str, model: str) -> tuple[list[float], dict[str, int]]:
        resp = await self.client.post(
            f"{self.base_url}/embeddings",
            headers={"Authorization": f"Bearer {self.api_key}"},
            json={"model": model, "input": text},
        )
        if resp.status_code >= 400:
            raise RuntimeError(
                f"AI embedding request failed: {resp.status_code} {resp.text[:500]}"
            )
        data = resp.json()
        usage = data.get("usage", {})
        # OpenAI embeddings report prompt_tokens + total_tokens (no completion
        # tokens), so completion is 0.
        return data["data"][0]["embedding"], {
            "prompt_tokens": usage.get("prompt_tokens", 0),
            "completion_tokens": usage.get("completion_tokens", 0),
        }

    async def close(self):
        await self.client.aclose()


class AnthropicProvider(AIProvider):
    def __init__(self, api_key: str, base_url: str | None = None):
        self.api_key = api_key
        self.base_url = base_url or "https://api.anthropic.com/v1"
        self.client = httpx.AsyncClient(timeout=60.0)

    async def chat(
        self,
        messages: list[dict[str, str]],
        model: str,
        temperature: float = 0.3,
        max_tokens: int = 2000,
    ) -> tuple[str, dict[str, int]]:
        # Separate system prompt.
        system = ""
        user_messages = []
        for m in messages:
            if m["role"] == "system":
                system = m["content"]
            else:
                user_messages.append(m)

        resp = await self.client.post(
            f"{self.base_url}/messages",
            headers={
                "x-api-key": self.api_key,
                "anthropic-version": "2023-06-01",
                "content-type": "application/json",
            },
            json={
                "model": model,
                "system": system,
                "messages": user_messages,
                "temperature": temperature,
                "max_tokens": max_tokens,
            },
        )
        resp.raise_for_status()
        data = resp.json()
        content = data["content"][0]["text"]
        usage = data.get("usage", {})
        return content, {
            "prompt_tokens": usage.get("input_tokens", 0),
            "completion_tokens": usage.get("output_tokens", 0),
        }

    async def embedding(self, text: str, model: str) -> tuple[list[float], dict[str, int]]:
        # Anthropic doesn't have a separate embeddings endpoint yet.
        # Fall back to a hash vector for now; replace when available.
        import hashlib

        digest = hashlib.sha256(text.encode()).digest()
        vector = [(b - 127.5) / 127.5 for b in digest] * 12
        usage = {"prompt_tokens": int(len(text.split()) * 1.3), "completion_tokens": 0}
        return vector, usage

    async def close(self):
        await self.client.aclose()


def get_provider(provider: str | None = None, api_key: str | None = None, base_url: str | None = None) -> AIProvider:
    """Factory returning a provider instance. If args not provided, uses global settings."""
    settings = get_settings()

    # "none" (the default for new users) means "I haven't configured my own
    # provider", so fall back to the app-level .env defaults rather than the
    # offline stub. Only an explicit real provider name is used as-is.
    if provider in (None, "", "none"):
        provider = None

    provider = provider or settings.ai_provider
    api_key = api_key or settings.ai_api_key
    base_url = base_url or settings.ai_base_url

    if provider == "openai":
        return OpenAIProvider(api_key, base_url or None)
    if provider == "anthropic":
        return AnthropicProvider(api_key, base_url or None)
    return NoneProvider()


# Convenience re-exports for the rest of the app.
async def chat_completion(
    messages: list[dict[str, str]],
    model: str | None = None,
    temperature: float = 0.3,
    max_tokens: int = 2000,
    provider: str | None = None,
    api_key: str | None = None,
    base_url: str | None = None,
) -> tuple[str, dict[str, int]]:
    settings = get_settings()
    prov = get_provider(provider, api_key, base_url)
    return await prov.chat(
        messages,
        model or settings.ai_chat_model,
        temperature,
        max_tokens,
    )


async def get_embedding(
    text: str,
    model: str | None = None,
    provider: str | None = None,
    api_key: str | None = None,
    base_url: str | None = None,
) -> tuple[list[float], dict[str, int]]:
    settings = get_settings()
    prov = get_provider(provider, api_key, base_url)
    return await prov.embedding(text, model or settings.ai_embedding_model)