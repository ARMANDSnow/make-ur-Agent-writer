"""Usage of the guided flow, updated only from the active workspace worker."""
from __future__ import annotations

import hashlib
import re
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, model_validator

from . import paths, workspace_files
from .cost_estimator import USD_TO_CNY, cost_cny, has_metered_model_pricing

_FILE = "outputs/continuation_usage.json"
_LIMIT = 64 * 1024
Count = Annotated[int, Field(strict=True, ge=0, le=10**14)]


class Totals(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    calls: Count = 0
    prompt: Count = 0
    cached: Count = 0
    output: Count = 0
    unavailable: Count = 0
    usd: float = Field(default=0, ge=0, allow_inf_nan=False)


def _label(model: str) -> str:
    # Never echo arbitrary endpoint names, URLs, tokens or request metadata.
    if model == "mock" or re.fullmatch(r"已定价模型 · [0-9a-f]{10}", model):
        return model
    if re.fullmatch(
        r"(?:openrouter/)?(?:(?:(?:deepseek|openai)/)?deepseek(?:-(?:chat|reasoner|v[0-9.]+|r1|pro|flash)){0,3}"
        r"|openai/gpt-5\.5(?:-(?:low|medium|high|xhigh|none))?)", model,
    ):
        return model
    return "已定价模型 · " + hashlib.sha256(model.encode()).hexdigest()[:10]


class Usage(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    models: dict[str, Totals] = Field(default_factory=dict, max_length=64)

    @model_validator(mode="after")
    def validate_totals(self):
        if any(_label(k) != k or v.cached > v.prompt for k, v in self.models.items()):
            raise ValueError("invalid usage")
        return self

    @classmethod
    def load(cls):
        try:
            return cls.model_validate_json(workspace_files.read_bytes(
                paths.workspace_name(), _FILE, max_bytes=_LIMIT,
            ))
        except FileNotFoundError:
            return cls()

    def view(self) -> dict:
        return {"usd_to_cny": USD_TO_CNY, "models": [
            {"name": name, **t.model_dump(), "cny": t.usd * USD_TO_CNY}
            for name, t in self.models.items()
        ]}

    def record(self, record: dict) -> None:
        if record.get("status") != "ok" and not (record.get("status") == "retry_error" and record.get("usage_unknown")):
            return  # Never bill local estimates of failed requests or terminal duplicates.
        model = record["model"].lower()
        if not has_metered_model_pricing(model):
            raise ValueError("missing pricing")
        row = self.models.setdefault(_label(model), Totals())
        row.calls += 1
        if record.get("usage_unknown") or (model != "mock" and record.get("usage_reliable") is not True):
            row.unavailable += 1
        else:
            prompt, cached, output = (record.get(k, 0) for k in (
                "prompt_tokens", "cache_read_tokens", "response_tokens",
            ))
            if any(type(x) is not int or x < 0 for x in (prompt, cached, output)) or cached > prompt:
                raise ValueError("invalid API usage")
            row.prompt += prompt
            row.cached += cached
            row.output += output
            if model != "mock":
                row.usd += cost_cny(prompt, cached, output, model) / USD_TO_CNY
        data = Usage.model_validate(self.model_dump()).model_dump()
        workspace_files.write_json_atomic(paths.workspace_name(), _FILE, data, max_bytes=_LIMIT)
