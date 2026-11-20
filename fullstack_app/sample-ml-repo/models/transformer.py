"""Decoder-only sequence transformer model definition."""

import torch
import torch.nn as nn

from config import ModelConfig
from models.attention import CausalSelfAttention
from models.embeddings import TokenPositionalEmbedding
from models.layers import FeedForwardBlock, RMSNorm


class TransformerBlock(nn.Module):
    def __init__(self, config: ModelConfig, max_seq_len: int) -> None:
        super().__init__()
        self.norm1 = RMSNorm(config.d_model)
        self.attn = CausalSelfAttention(
            d_model=config.d_model,
            n_heads=config.n_heads,
            max_seq_len=max_seq_len,
            dropout=config.dropout,
        )
        self.norm2 = RMSNorm(config.d_model)
        self.ffn = FeedForwardBlock(
            d_model=config.d_model,
            d_ff=config.d_ff,
            dropout=config.dropout,
        )

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        x = x + self.attn(self.norm1(x))
        x = x + self.ffn(self.norm2(x))
        return x


class SequenceTransformer(nn.Module):
    def __init__(self, vocab_size: int, max_seq_len: int, config: ModelConfig) -> None:
        super().__init__()
        self.max_seq_len = max_seq_len
        self.embeddings = TokenPositionalEmbedding(
            vocab_size=vocab_size,
            d_model=config.d_model,
            max_seq_len=max_seq_len,
            dropout=config.dropout,
        )
        self.blocks = nn.ModuleList(
            [TransformerBlock(config, max_seq_len) for _ in range(config.n_layers)]
        )
        self.final_norm = RMSNorm(config.d_model)
        self.lm_head = nn.Linear(config.d_model, vocab_size, bias=False)

        if config.tie_weights:
            self.lm_head.weight = self.embeddings.token_emb.weight

    def forward(self, token_ids: torch.Tensor) -> torch.Tensor:
        x = self.embeddings(token_ids)
        for block in self.blocks:
            x = block(x)
        x = self.final_norm(x)
        return self.lm_head(x)
