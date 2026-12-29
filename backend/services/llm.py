"""One place for how Athena calls Claude: models, effort, refusals and truncation."""
import logging
from typing import Any

import anthropic

from config import model_list, settings

logger = logging.getLogger(__name__)

# The SDK rejects an empty key when the client is built, which would stop the API
# from starting. `require_key` reports the missing key when a call is made.
API_KEY = settings.ANTHROPIC_API_KEY or "not-configured"
MODELS = model_list(settings.ANTHROPIC_MODELS)

# Current Claude models always think before answering, and thinking counts towards
# max_tokens, so each limit is the expected answer length plus this headroom.
THINKING_HEADROOM = 1024
EFFORT = {"effort": "low"}


class ModelUnavailable(RuntimeError):
    """Claude cannot be used: no key is set, or no configured model exists."""


class ModelRefused(RuntimeError):
    """Claude declined the request."""


def require_key() -> None:
    if not settings.ANTHROPIC_API_KEY:
        raise ModelUnavailable("ANTHROPIC_API_KEY is not set")


def response_text(response: Any) -> str:
    """Join the text blocks. The first block of a response can be a thinking block."""
    if response.stop_reason == "refusal":
        raise ModelRefused("Claude declined this request")
    text = "".join(block.text for block in response.content if block.type == "text").strip()
    if not text:
        raise RuntimeError(f"Claude returned no text (stop reason: {response.stop_reason})")
    return text


def complete(
    client: anthropic.Anthropic,
    *,
    messages: list[dict],
    answer_tokens: int,
    system: str | None = None,
) -> str:
    """Return Claude's answer, moving to the next model only if one has been retired."""
    require_key()
    options: dict[str, Any] = {"system": system} if system else {}
    for model in MODELS:
        try:
            response = client.messages.create(
                model=model,
                max_tokens=answer_tokens + THINKING_HEADROOM,
                output_config=EFFORT,
                messages=messages,
                **options,
            )
        except anthropic.NotFoundError:
            logger.error("Claude model %s does not exist any more; trying the next one", model)
            continue
        return response_text(response)
    raise ModelUnavailable("None of ANTHROPIC_MODELS exists")
