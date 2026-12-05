"""One-time public download; runtime inference remains completely offline."""
import os
from pathlib import Path
os.environ['HF_HUB_OFFLINE']='0';os.environ['TRANSFORMERS_OFFLINE']='0'
from huggingface_hub import snapshot_download
MODEL='intfloat/multilingual-e5-small'
REVISION='614241f622f53c4eeff9890bdc4f31cfecc418b3'
target=Path(os.environ.get('DMI_MODEL_TARGET','.runtime/models/e5'))
target.mkdir(parents=True,exist_ok=True)
snapshot_download(MODEL,revision=REVISION,local_dir=target,allow_patterns=['*.json','*.txt','*.safetensors','sentencepiece.bpe.model','1_Pooling/*'],max_workers=3)
(target/'REVISION').write_text(REVISION)
print('Pinned local model ready:',target)
