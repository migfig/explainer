"""Main training CLI entrypoint for the sequence language model."""

import argparse
from pathlib import Path

from config import ExperimentConfig
from data.dataset import create_dataloaders
from data.tokenizer import CharSubwordTokenizer
from models.transformer import SequenceTransformer
from training.loop import Trainer
from training.loss import LabelSmoothedCrossEntropy
from training.optimizer import build_optimizer_and_scheduler
from utils.checkpoint import load_checkpoint
from utils.logging_utils import ExperimentLogger
from utils.seed import set_deterministic_seed


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Train sequence transformer")
    parser.add_argument("--epochs", type=int, default=20)
    parser.add_argument("--batch-size", type=int, default=32)
    parser.add_argument("--lr", type=float, default=3e-4)
    parser.add_argument("--resume", type=Path, default=None)
    parser.add_argument("--device", type=str, default="cuda")
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    cfg = ExperimentConfig(device=args.device)
    cfg.train.epochs = args.epochs
    cfg.data.batch_size = args.batch_size
    cfg.train.learning_rate = args.lr
    cfg.train.resume_from = args.resume

    set_deterministic_seed(cfg.train.seed)
    logger = ExperimentLogger(cfg.experiment_name, cfg.train.checkpoint_dir)

    tokenizer = CharSubwordTokenizer.from_corpus(cfg.data.corpus_path, cfg.data.vocab_size)
    train_loader, val_loader = create_dataloaders(cfg.data, tokenizer)

    model = SequenceTransformer(
        vocab_size=tokenizer.vocab_size,
        max_seq_len=cfg.data.max_seq_len,
        config=cfg.model,
    ).to(cfg.device)

    total_steps = len(train_loader) * cfg.train.epochs
    optimizer, scheduler = build_optimizer_and_scheduler(model, cfg.train, total_steps)
    criterion = LabelSmoothedCrossEntropy(smoothing=cfg.train.label_smoothing)

    start_epoch = 0
    if cfg.train.resume_from is not None:
        start_epoch = load_checkpoint(cfg.train.resume_from, model, optimizer, scheduler)
        logger.info(f"Resumed checkpoint from epoch {start_epoch}")

    trainer = Trainer(
        model=model,
        optimizer=optimizer,
        scheduler=scheduler,
        criterion=criterion,
        config=cfg,
        logger=logger,
    )
    trainer.fit(train_loader, val_loader, start_epoch=start_epoch)


if __name__ == "__main__":
    main()
