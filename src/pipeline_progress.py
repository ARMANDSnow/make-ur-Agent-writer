"""Project the progress of nested novel operations into their enclosing pipeline."""

from __future__ import annotations

from collections.abc import Callable, Sequence

ProgressCallback = Callable[[str, float], None]


class PipelineProgress:
    def __init__(self, steps: Sequence[str], callback: ProgressCallback | None, *, total: int | None = None):
        self.steps = steps
        self.callback = callback
        self.total = len(steps) if total is None else total

    def begin(self, step: str) -> None:
        if self.callback is not None:
            self.callback(step, self.steps.index(step) / self.total)

    def within(self, step: str) -> ProgressCallback | None:
        callback = self.callback
        if callback is None:
            return None
        index = self.steps.index(step)
        high_water = 0.0

        def report(label: str, fraction: float) -> None:
            nonlocal high_water
            # A nested retry can restart its own progress. Keep the enclosing
            # progress bar monotonic while still sending every cancellation check.
            high_water = max(high_water, min(1.0, fraction))
            nested = label if label.startswith(step + ":") else f"{step}:{label}"
            callback(nested, (index + high_water) / self.total)

        return report

    def done(self) -> None:
        if self.callback is not None:
            self.callback("done", 1.0)
