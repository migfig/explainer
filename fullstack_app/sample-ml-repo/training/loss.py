"""Next-token cross-entropy loss with optional label smoothing."""

import torch
import torch.nn as nn
import torch.nn.functional as F


class LabelSmoothedCrossEntropy(nn.Module):
    def __init__(self, smoothing: float = 0.0, ignore_index: int = 0) -> None:
        super().__init__()
        self.smoothing = smoothing
        self.ignore_index = ignore_index

    def forward(self, logits: torch.Tensor, targets: torch.Tensor) -> torch.Tensor:
        vocab_size = logits.size(-1)
        flat_logits = logits.reshape(-1, vocab_size)
        flat_targets = targets.reshape(-1)
        return F.cross_entropy(
            flat_logits,
            flat_targets,
            ignore_index=self.ignore_index,
            label_smoothing=self.smoothing,
        )
