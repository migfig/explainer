"""Standalone model evaluation script over a held-out validation split."""

import argparse
from pathlib import Path

import torch

from config import ExperimentConfig
from data.dataset import create_dataloaders
from data.tokenizer import CharSubwordTokenizer
from models.transformer import SequenceTransformer
from training.loss import LabelSmoothedCrossEntropy
from training.metrics import compute_perplexity, token_accuracy
from utils.checkpoint import load_checkpoint
from utils.seed import set_deterministic_seed


def evaluate_checkpoint(checkpoint_path: Path, device: str = "cpu") -> dict[str, float]:
    cfg = ExperimentConfig(device=device)
    set_deterministic_seed(cfg.train.seed)

    tokenizer = CharSubwordTokenizer.from_corpus(cfg.data.corpus_path, cfg.data.vocab_size)
    _, val_loader = create_dataloaders(cfg.data, tokenizer)

    model = SequenceTransformer(
        vocab_size=tokenizer.vocab_size,
        max_seq_len=cfg.data.max_seq_len,
        config=cfg.model,
    ).to(device)
    load_checkpoint(checkpoint_path, model)
    model.eval()

    criterion = LabelSmoothedCrossEntropy(smoothing=0.0)
    total_loss = 0.0
    total_acc = 0.0
    batches = 0

    with torch.no_grad():
        for inputs, targets in val_loader:
            inputs = inputs.to(device)
            targets = targets.to(device)
            logits = model(inputs)
            total_loss += float(criterion(logits, targets).item())
            total_acc += token_accuracy(logits, targets)
            batches += 1

    mean_loss = total_loss / max(1, batches)
    return {
        "val_loss": mean_loss,
        "perplexity": compute_perplexity(mean_loss),
        "token_accuracy": total_acc / max(1, batches),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Evaluate saved model checkpoint")
    parser.add_argument("checkpoint", type=Path)
    parser.add_argument("--device", type=str, default="cpu")
    args = parser.parse_args()

    results = evaluate_checkpoint(args.checkpoint, args.device)
    for k, v in results.items():
        print(f"{k}: {v:.4f}")


if __name__ == "__main__":
    main()
