"""Dataset windowing and DataLoader construction for next-token prediction."""

from typing import Tuple

import torch
from torch.utils.data import DataLoader, Dataset

from config import DataConfig
from data.tokenizer import CharSubwordTokenizer
from data.transforms import apply_token_dropout


class SlidingWindowDataset(Dataset):
    def __init__(self, token_ids: list[int], seq_len: int, is_train: bool = True) -> None:
        self.tokens = torch.tensor(token_ids, dtype=torch.long)
        self.seq_len = seq_len
        self.is_train = is_train

    def __len__(self) -> int:
        return max(0, len(self.tokens) - self.seq_len - 1)

    def __getitem__(self, idx: int) -> Tuple[torch.Tensor, torch.Tensor]:
        x = self.tokens[idx : idx + self.seq_len].clone()
        y = self.tokens[idx + 1 : idx + self.seq_len + 1].clone()
        if self.is_train:
            x = apply_token_dropout(x, drop_prob=0.02)
        return x, y


def create_dataloaders(
    config: DataConfig,
    tokenizer: CharSubwordTokenizer,
) -> Tuple[DataLoader, DataLoader]:
    text = config.corpus_path.read_text(encoding="utf-8") if config.corpus_path.exists() else ""
    ids = tokenizer.encode(text)
    split_idx = int(len(ids) * (1.0 - config.val_split))

    train_ds = SlidingWindowDataset(ids[:split_idx], config.max_seq_len, is_train=True)
    val_ds = SlidingWindowDataset(ids[split_idx:], config.max_seq_len, is_train=False)

    train_loader = DataLoader(
        train_ds,
        batch_size=config.batch_size,
        shuffle=True,
        num_workers=config.num_workers,
        drop_last=True,
    )
    val_loader = DataLoader(
        val_ds,
        batch_size=config.batch_size,
        shuffle=False,
        num_workers=config.num_workers,
    )
    return train_loader, val_loader
