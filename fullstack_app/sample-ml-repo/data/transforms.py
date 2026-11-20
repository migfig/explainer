"""Stochastic input token perturbations applied during training."""

import torch


def apply_token_dropout(tokens: torch.Tensor, drop_prob: float = 0.02, mask_id: int = 1) -> torch.Tensor:
    if drop_prob <= 0.0:
        return tokens
    noise = torch.rand(tokens.shape, device=tokens.device)
    corrupted = tokens.clone()
    corrupted[noise < drop_prob] = mask_id
    return corrupted
