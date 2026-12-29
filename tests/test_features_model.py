import ast
from pathlib import Path

import torch

from src.features import Featurizer, stable_hash, tokenize
from src.model import FastText, collate

EXPECTED_QUEUES = [
    "Technical Support",
    "Product Support",
    "Customer Service",
    "IT Support",
    "Billing and Payments",
    "Returns and Exchanges",
]


def test_tokenize():
    assert tokenize("Charged TWICE, again!") == [
        "charged",
        "twice",
        "again",
    ]


def test_stable_hash():
    assert stable_hash("charged twice") == 3877460733


def test_bigrams():
    featurizer = Featurizer.fit(
        ["refund my payment", "refund my order"],
        ngrams=2,
        min_count=1,
        buckets=100,
    )

    ids = featurizer.transform_one("refund my payment")

    assert len(ids) == 5
    assert all(i > len(featurizer.vocab) for i in ids[3:])
    assert max(ids) < featurizer.num_embeddings


def test_unknown_words():
    featurizer = Featurizer.fit(
        ["hello world"],
        ngrams=1,
        min_count=1,
    )

    assert featurizer.transform_one("zzz") == [0]
    assert featurizer.transform_one("") == [0]


def test_featurizer_save_load_roundtrip(tmp_path):
    featurizer = Featurizer.fit(
        ["billing invoice refund", "billing payment failed"],
        ngrams=2,
        min_count=1,
        buckets=256,
    )

    path = tmp_path / "featurizer.json"
    featurizer.save(path)
    reloaded = Featurizer.load(path)

    assert reloaded.num_embeddings == featurizer.num_embeddings
    assert reloaded.transform_one("billing invoice") == featurizer.transform_one("billing invoice")


def test_model_output_shape():
    model = FastText(
        num_embeddings=50,
        dim=10,
        num_classes=len(EXPECTED_QUEUES),
    )

    ids, offsets = collate([
        [1, 2, 3],
        [4],
        [5, 6],
    ])

    logits = model(ids, offsets)
    assert logits.shape == (3, len(EXPECTED_QUEUES))


def test_prediction_probabilities_valid_for_six_queues():
    torch.manual_seed(42)
    model = FastText(
        num_embeddings=100,
        dim=16,
        num_classes=len(EXPECTED_QUEUES),
    )
    model.eval()

    ids, offsets = collate([[1, 5, 12, 44]])
    with torch.inference_mode():
        probs = torch.softmax(model(ids, offsets), dim=1)[0]

    assert probs.shape == (6,)
    assert torch.all(probs >= 0.0)
    assert torch.all(probs <= 1.0)
    assert torch.isclose(probs.sum(), torch.tensor(1.0), atol=1e-5)

    pred_index = int(probs.argmax().item())
    assert EXPECTED_QUEUES[pred_index] in EXPECTED_QUEUES


def test_selected_queues_match_six_categories():
    # Parse src/prepare.py without importing Hugging Face `datasets` (not installed in CI serve image).
    prepare_path = Path(__file__).resolve().parents[1] / "src" / "prepare.py"
    tree = ast.parse(prepare_path.read_text(encoding="utf-8"))
    queues = None
    for node in tree.body:
        if isinstance(node, ast.Assign):
            for target in node.targets:
                if isinstance(target, ast.Name) and target.id == "SELECTED_QUEUES":
                    queues = ast.literal_eval(node.value)

    assert queues == EXPECTED_QUEUES
    assert len(set(queues)) == 6
