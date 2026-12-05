"""Single-use encrypted handoff to the offline parser. Never backed up."""
from datetime import datetime,timezone,timedelta
from uuid import uuid4
import base64,hashlib,json
from cryptography.fernet import Fernet

class EphemeralSecrets:
    def __init__(self,repo,seed):
        self.repo=repo;self.cipher=Fernet(base64.urlsafe_b64encode(hashlib.sha256(seed.encode()).digest()))
    def put(self,value):
        ticket=str(uuid4());payload={'value':value,'expires':(datetime.now(timezone.utc)+timedelta(minutes=5)).isoformat()}
        self.repo.kv_set('ephemeral:'+ticket,self.cipher.encrypt(json.dumps(payload).encode()).decode());return ticket
    def take(self,ticket):
        if not ticket:return None
        with self.repo.transaction() as tx:
            tx.advisory('ephemeral:'+ticket);ciphertext=tx.kv_get('ephemeral:'+ticket)
            tx.kv_set('ephemeral:'+ticket,None)
        if not ciphertext:return None
        payload=json.loads(self.cipher.decrypt(ciphertext.encode()))
        return payload['value'] if payload['expires']>datetime.now(timezone.utc).isoformat() else None

    def cleanup(self):
        for row in self.repo.list('settings_and_operations'):
            if not row['id'].startswith('ephemeral:') or not row['value']:continue
            try:expired=json.loads(self.cipher.decrypt(row['value'].encode()))['expires']<datetime.now(timezone.utc).isoformat()
            except Exception:expired=True
            if expired:self.repo.kv_set(row['id'],None)
