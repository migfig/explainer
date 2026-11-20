"""Hyperparameter and path configuration for sequence transformer training."""

from dataclasses import dataclass, field
from pathlib import Path
from typing import Optional


@dataclass
class DataConfig:
    corpus_path: Path = Path("data/corpus.txt")
    vocab_size: int = 8192
    max_seq_len: int = 256
    batch_size: int = 32
    val_split: float = 0.1
    num_workers: int = 2


@dataclass
class ModelConfig:
    d_model: int = 256
    n_heads: int = 8
    n_layers: int = 6
    d_ff: int = 1024
    dropout: float = 0.1
    tie_weights: bool = True


@dataclass
class TrainConfig:
    epochs: int = 20
    learning_rate: float = 3e-4
    min_lr: float = 3e-5
    weight_decay: float = 0.01
    warmup_steps: int = 500
    grad_clip_norm: float = 1.0
    label_smoothing: float = 0.05
    checkpoint_dir: Path = Path("checkpoints")
    resume_from: Optional[Path] = None
    seed: int = 42
    eval_interval: int = 200


@dataclass
class ExperimentConfig:
    experiment_name: str = "nano-seq-lm"
    device: str = "cuda"
    data: DataConfig = field(default_factory=DataConfig)
    model: ModelConfig = field(default_factory=ModelConfig)
    train: TrainConfig = field(default_factory=TrainConfig)
