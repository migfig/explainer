"""Evaluation metrics for autoregressive language modeling."""

import math
import torch


def compute_perplexity(mean_loss: float) -> float:
    return math.exp(min(20.0, mean_loss))


def token_accuracy(logits: torch.Tensor, targets: torch.Tensor, ignore_index: int = 0) -> float:
    preds = logits.argmax(dim=-1)
    mask = targets != ignore_index
    valid = int(mask.sum().item())
    if valid == 0:
        return 0.0
    correct = int(((preds == targets) & mask).sum().item())
    return correct / valid
