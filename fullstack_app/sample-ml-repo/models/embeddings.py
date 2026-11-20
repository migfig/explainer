"""Token and learned positional embedding table."""

import torch
import torch.nn as nn


class TokenPositionalEmbedding(nn.Module):
    def __init__(self, vocab_size: int, d_model: int, max_seq_len: int, dropout: float) -> None:
        super().__init__()
        self.token_emb = nn.Embedding(vocab_size, d_model)
        self.pos_emb = nn.Embedding(max_seq_len, d_model)
        self.drop = nn.Dropout(dropout)

    def forward(self, token_ids: torch.Tensor) -> torch.Tensor:
        _, seq_len = token_ids.shape
        positions = torch.arange(0, seq_len, device=token_ids.device).unsqueeze(0)
        return self.drop(self.token_emb(token_ids) + self.pos_emb(positions))
