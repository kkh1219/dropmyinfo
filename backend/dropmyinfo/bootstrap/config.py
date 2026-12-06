from dataclasses import dataclass,field
from pathlib import Path
import os
from urllib.parse import quote,urlsplit
from cryptography.fernet import Fernet


def secret(name,default=''):
    path=Path('/run/secrets')/name
    return path.read_text().strip() if path.exists() else default


@dataclass
class Config:
    database_url:str
    data_dir:Path
    secrets_dir:Path
    app_origin:str='https://127.0.0.1:8443'
    dev:bool=False
    bootstrap_secret:str=''
    local_secret:str=''
    internal_secret:str=''
    encryption_key:str=''
    model_dir:Path=Path('/models/e5')
    embeddings_enabled:bool=True
    testing:bool=False
    home_mascot_enabled:bool=False

    def __post_init__(self):
        # Never inherit a billable API key or arbitrary inference endpoint.
        for name in ['OPENAI_API_KEY','OPENAI_ORG_ID','OPENAI_BASE_URL','ANTHROPIC_API_KEY']:
            if os.environ.get(name):raise RuntimeError(f'{name} is forbidden for this subscription-only service')
        self.data_dir=Path(self.data_dir);self.secrets_dir=Path(self.secrets_dir)
        self.data_dir.mkdir(parents=True,exist_ok=True);self.secrets_dir.mkdir(parents=True,exist_ok=True)
        keyfile=self.secrets_dir/'encryption.key'
        if not self.encryption_key:
            if keyfile.exists():self.encryption_key=keyfile.read_text().strip()
            elif self.dev:
                self.encryption_key=Fernet.generate_key().decode();keyfile.write_text(self.encryption_key);keyfile.chmod(0o600)
            else:raise RuntimeError('Encryption key is required')
        if not self.bootstrap_secret:raise RuntimeError('Bootstrap secret is required')
        if not self.dev and (not self.internal_secret or not self.local_secret):raise RuntimeError('Internal and local gateway secrets are required')
        origin=urlsplit(self.app_origin)
        if origin.scheme!='https' and not (self.dev and origin.hostname in {'127.0.0.1','localhost','testserver'}):raise RuntimeError('LAN service requires HTTPS')

    @classmethod
    def from_env(cls):
        dev=os.environ.get('DMI_DEV')=='1'
        url=os.environ.get('DMI_DATABASE_URL')
        if not url:
            password=secret('db_password')
            url=f"postgresql+psycopg://dropmyinfo:{quote(password,safe='')}@{os.environ.get('DMI_DB_HOST','db')}:5432/{os.environ.get('DMI_DB_NAME','dropmyinfo')}"
        return cls(database_url=url,data_dir=Path(os.environ.get('DMI_DATA_DIR','/data')),secrets_dir=Path(os.environ.get('DMI_CREDENTIALS_DIR','/data/credentials')),app_origin=os.environ.get('DMI_APP_ORIGIN','https://127.0.0.1:8443'),dev=dev,bootstrap_secret=secret('bootstrap',os.environ.get('DMI_BOOTSTRAP','')),local_secret=secret('local_gateway',os.environ.get('DMI_LOCAL_SECRET','')),internal_secret=secret('internal_key',os.environ.get('DMI_INTERNAL_SECRET','')),encryption_key=secret('encryption_key'),model_dir=Path(os.environ.get('DMI_MODEL_DIR','/models/e5')),embeddings_enabled=os.environ.get('DMI_EMBEDDINGS','1')=='1',home_mascot_enabled=os.environ.get('DMI_HOME_MASCOT','0')=='1')
