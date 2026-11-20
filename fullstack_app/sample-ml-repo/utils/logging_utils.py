"""Structured console and JSONL metric logging for training runs."""

import json
import time
from pathlib import Path


class ExperimentLogger:
    def __init__(self, experiment_name: str, output_dir: Path) -> None:
        self.experiment_name = experiment_name
        self.output_dir = output_dir
        self.output_dir.mkdir(parents=True, exist_ok=True)
        self.metrics_file = self.output_dir / f"{experiment_name}_metrics.jsonl"

    def info(self, message: str) -> None:
        stamp = time.strftime("%H:%M:%S")
        print(f"[{stamp}] [{self.experiment_name}] {message}")

    def log_metrics(self, epoch: int, step: int, metrics: dict[str, float]) -> None:
        record = {"epoch": epoch, "step": step, "ts": time.time(), **metrics}
        with self.metrics_file.open("a", encoding="utf-8") as fh:
            fh.write(json.dumps(record) + "\n")
        formatted = " ".join(f"{k}={v:.4f}" for k, v in metrics.items())
        self.info(f"epoch={epoch} step={step} {formatted}")
