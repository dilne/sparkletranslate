"""Converts a MarianMT model from Hugging Face so the extension can run it.

    pip install "torch<2.8" "transformers<4.54" "optimum[onnxruntime]<2" sentencepiece
    python tools/convert_model.py techiaith/mt-dspec-health-en-cy <revision>

Writes to extension/models/<model id>/. The tokenizer layout follows Transformers.js's own
scripts/extra/marian.py.
"""
import json
import shutil
import sys
import tempfile
from pathlib import Path

from huggingface_hub import snapshot_download
from onnxruntime.quantization import QuantType, quantize_dynamic
from optimum.exporters.onnx import main_export
from transformers import MarianTokenizer


def tokenizer_json(tokenizer, vocab):
    """Marian has separate source and target tokenizers. This merges them into one."""
    special = tokenizer.all_special_tokens
    eos = tokenizer.eos_token
    scores = {}
    for spm in (tokenizer.spm_source, tokenizer.spm_target):
        for i in range(spm.GetPieceSize()):
            piece = spm.IdToPiece(i)
            scores[piece] = max(scores.get(piece, -100), spm.GetScore(i))
    sequence = [{'Sequence': {'id': 'A', 'type_id': 0}}, {'SpecialToken': {'id': eos, 'type_id': 0}}]
    metaspace = {'type': 'Metaspace', 'replacement': '\u2581', 'add_prefix_space': True}
    return {
        'version': '1.0',
        'truncation': None,
        'padding': None,
        'added_tokens': [
            {'id': vocab[token], 'special': True, 'content': token, 'single_word': False,
             'lstrip': False, 'rstrip': False, 'normalized': False}
            for token in special
        ],
        'normalizer': {'type': 'Precompiled', 'precompiled_charsmap': None},
        'pre_tokenizer': {'type': 'Sequence', 'pretokenizers': [{'type': 'WhitespaceSplit'}, metaspace]},
        'post_processor': {
            'type': 'TemplateProcessing',
            'single': sequence,
            'pair': sequence + [{'Sequence': {'id': 'B', 'type_id': 0}}, sequence[1]],
            'special_tokens': {eos: {'id': eos, 'ids': [vocab[eos]], 'tokens': [eos]}},
        },
        'decoder': metaspace,
        'model': {
            'type': 'Unigram',
            'unk_id': vocab[tokenizer.unk_token],
            'vocab': [[token, 0.0 if token in special else scores.get(token, -100)]
                      for token, _ in sorted(vocab.items(), key=lambda item: item[1])],
        },
    }


def main(model_id, revision):
    out = Path(__file__).parent.parent / 'extension' / 'models' / model_id
    (out / 'onnx').mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as temp:
        source = Path(temp) / 'source'
        exported = Path(temp) / 'onnx'
        # Only the safetensors weights: pickled .bin files can contain code.
        snapshot_download(model_id, revision=revision, local_dir=source, ignore_patterns=['*.bin', '*.h5'])
        main_export(str(source), output=exported, task='text2text-generation-with-past')
        for name in ('encoder_model', 'decoder_model_merged'):
            quantize_dynamic(exported / f'{name}.onnx', out / 'onnx' / f'{name}_quantized.onnx',
                             weight_type=QuantType.QInt8, extra_options={'EnableSubgraph': True})
        for name in ('config.json', 'generation_config.json'):
            shutil.copy(exported / name, out / name)
        tokenizer = MarianTokenizer.from_pretrained(source)
        vocab = json.loads((source / 'vocab.json').read_text(encoding='utf-8'))
        (out / 'tokenizer.json').write_text(
            json.dumps(tokenizer_json(tokenizer, vocab), ensure_ascii=False), encoding='utf-8')
        (out / 'tokenizer_config.json').write_text(json.dumps({
            'tokenizer_class': 'MarianTokenizer', 'eos_token': tokenizer.eos_token,
            'unk_token': tokenizer.unk_token, 'pad_token': tokenizer.pad_token, 'model_max_length': 512,
        }, indent=2), encoding='utf-8')
    for file in sorted(out.rglob('*')):
        if file.is_file():
            print(f'{file.stat().st_size / 1e6:8.1f} MB  {file.relative_to(out)}')


if __name__ == '__main__':
    main(*sys.argv[1:])
