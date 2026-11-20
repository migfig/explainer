"""Epoch training and periodic validation loop coordinator."""

import torch
import torch.nn as nn
from torch.utils.data import DataLoader

from config import ExperimentConfig
from training.metrics import compute_perplexity, token_accuracy
from utils.checkpoint import save_checkpoint
from utils.logging_utils import ExperimentLogger


class Trainer:
    def __init__(
        self,
        model: nn.Module,
        optimizer: torch.optim.Optimizer,
        scheduler: torch.optim.lr_scheduler.LRScheduler,
        criterion: nn.Module,
        config: ExperimentConfig,
        logger: ExperimentLogger,
    ) -> None:
        self.model = model
        self.optimizer = optimizer
        self.scheduler = scheduler
        self.criterion = criterion
        self.config = config
        self.logger = logger
        self.global_step = 0
        self.best_val_loss = float("inf")

    def fit(self, train_loader: DataLoader, val_loader: DataLoader, start_epoch: int = 0) -> None:
        for epoch in range(start_epoch, self.config.train.epochs):
            train_loss = self._run_epoch(train_loader, val_loader, epoch)
            val_loss, val_acc = self.evaluate(val_loader)
            self.logger.log_metrics(
                epoch=epoch,
                step=self.global_step,
                metrics={
                    "train_loss": train_loss,
                    "val_loss": val_loss,
                    "val_ppl": compute_perplexity(val_loss),
                    "val_acc": val_acc,
                },
            )
            if val_loss < self.best_val_loss:
                self.best_val_loss = val_loss
                save_checkpoint(
                    self.config.train.checkpoint_dir / "best.pt",
                    self.model,
                    self.optimizer,
                    self.scheduler,
                    epoch + 1,
                )

    def _run_epoch(self, train_loader: DataLoader, val_loader: DataLoader, epoch: int) -> float:
        self.model.train()
        running_loss = 0.0
        steps = 0
        device = self.config.device

        for inputs, targets in train_loader:
            inputs = inputs.to(device)
            targets = targets.to(device)

            self.optimizer.zero_grad(set_to_none=True)
            logits = self.model(inputs)
            loss = self.criterion(logits, targets)
            loss.backward()

            torch.nn.utils.clip_grad_norm_(
                self.model.parameters(),
                self.config.train.grad_clip_norm,
            )
            self.optimizer.step()
            self.scheduler.step()

            running_loss += float(loss.item())
            steps += 1
            self.global_step += 1

            if self.global_step % self.config.train.eval_interval == 0:
                val_loss, val_acc = self.evaluate(val_loader)
                self.logger.info(
                    f"epoch={epoch} step={self.global_step} val_loss={val_loss:.4f} val_acc={val_acc:.3f}"
                )
                self.model.train()

        return running_loss / max(1, steps)

    @torch.no_grad()
    def evaluate(self, val_loader: DataLoader) -> tuple[float, float]:
        self.model.eval()
        total_loss = 0.0
        total_acc = 0.0
        batches = 0
        device = self.config.device

        for inputs, targets in val_loader:
            inputs = inputs.to(device)
            targets = targets.to(device)
            logits = self.model(inputs)
            total_loss += float(self.criterion(logits, targets).item())
            total_acc += token_accuracy(logits, targets)
            batches += 1

        return total_loss / max(1, batches), total_acc / max(1, batches)
