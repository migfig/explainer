"""Deterministic character-to-index tokenizer with reserved control tokens."""

from pathlib import Path


class CharSubwordTokenizer:
    PAD_TOKEN = "<pad>"
    UNK_TOKEN = "<unk>"

    def __init__(self, tokens: list[str]) -> None:
        self.itos = [self.PAD_TOKEN, self.UNK_TOKEN] + tokens
        self.stoi = {tok: idx for idx, tok in enumerate(self.itos)}
        self.pad_id = 0
        self.unk_id = 1

    @property
    def vocab_size(self) -> int:
        return len(self.itos)

    @classmethod
    def from_corpus(cls, path: Path, max_vocab: int) -> "CharSubwordTokenizer":
        if not path.exists():
            default_chars = list("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 .,!?\n")
            return cls(default_chars[: max(1, max_vocab - 2)])
        text = path.read_text(encoding="utf-8")
        unique_chars = sorted(set(text))[: max(1, max_vocab - 2)]
        return cls(unique_chars)

    def encode(self, text: str) -> list[int]:
        return [self.stoi.get(ch, self.unk_id) for ch in text]

    def decode(self, ids: list[int]) -> str:
        return "".join(self.itos[i] for i in ids if 0 <= i < len(self.itos) and i != self.pad_id)
