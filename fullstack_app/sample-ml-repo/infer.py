"""Autoregressive text generation entrypoint using a trained checkpoint."""

import argparse
from pathlib import Path

import torch

from config import ExperimentConfig
from data.tokenizer import CharSubwordTokenizer
from models.transformer import SequenceTransformer
from utils.checkpoint import load_checkpoint


@torch.no_grad()
def generate_tokens(
    model: SequenceTransformer,
    tokenizer: CharSubwordTokenizer,
    prompt: str,
    max_new_tokens: int,
    temperature: float,
    device: str,
) -> str:
    model.eval()
    ids = tokenizer.encode(prompt)
    tokens = torch.tensor([ids], dtype=torch.long, device=device)

    for _ in range(max_new_tokens):
        window = tokens[:, -model.max_seq_len :]
        logits = model(window)[:, -1, :] / max(temperature, 1e-5)
        probs = torch.softmax(logits, dim=-1)
        next_id = torch.multinomial(probs, num_samples=1)
        tokens = torch.cat([tokens, next_id], dim=1)

    return tokenizer.decode(tokens[0].tolist())


def main() -> None:
    parser = argparse.ArgumentParser(description="Run autoregressive inference")
    parser.add_argument("checkpoint", type=Path)
    parser.add_argument("--prompt", type=str, default="The gradient")
    parser.add_argument("--max-tokens", type=int, default=64)
    parser.add_argument("--temperature", type=float, default=0.8)
    parser.add_argument("--device", type=str, default="cpu")
    args = parser.parse_args()

    cfg = ExperimentConfig(device=args.device)
    tokenizer = CharSubwordTokenizer.from_corpus(cfg.data.corpus_path, cfg.data.vocab_size)
    model = SequenceTransformer(tokenizer.vocab_size, cfg.data.max_seq_len, cfg.model).to(args.device)
    load_checkpoint(args.checkpoint, model)

    output = generate_tokens(model, tokenizer, args.prompt, args.max_tokens, args.temperature, args.device)
    print(output)


if __name__ == "__main__":
    main()
