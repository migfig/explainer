"""AdamW optimizer parameter grouping and cosine warmup learning rate schedule."""

import math
import torch
import torch.nn as nn

from config import TrainConfig


def build_optimizer_and_scheduler(
    model: nn.Module,
    config: TrainConfig,
    total_steps: int,
) -> tuple[torch.optim.Optimizer, torch.optim.lr_scheduler.LambdaLR]:
    decay_params = []
    no_decay_params = []

    for name, param in model.named_parameters():
        if not param.requires_grad:
            continue
        if param.ndim < 2 or "bias" in name or "norm" in name or "emb" in name:
            no_decay_params.append(param)
        else:
            decay_params.append(param)

    optimizer = torch.optim.AdamW(
        [
            {"params": decay_params, "weight_decay": config.weight_decay},
            {"params": no_decay_params, "weight_decay": 0.0},
        ],
        lr=config.learning_rate,
        betas=(0.9, 0.95),
    )

    min_ratio = config.min_lr / max(config.learning_rate, 1e-12)

    def lr_lambda(step: int) -> float:
        if step < config.warmup_steps:
            return float(step + 1) / float(max(1, config.warmup_steps))
        progress = float(step - config.warmup_steps) / float(max(1, total_steps - config.warmup_steps))
        progress = min(1.0, max(0.0, progress))
        cosine = 0.5 * (1.0 + math.cos(math.pi * progress))
        return min_ratio + (1.0 - min_ratio) * cosine

    scheduler = torch.optim.lr_scheduler.LambdaLR(optimizer, lr_lambda)
    return optimizer, scheduler
