"""Reproducibility helpers for Python, NumPy, and PyTorch RNG state."""

import random
import torch


def set_deterministic_seed(seed: int) -> None:
    random.seed(seed)
    torch.manual_seed(seed)
    if torch.cuda.is_available():
        torch.cuda.manual_seed_all(seed)
