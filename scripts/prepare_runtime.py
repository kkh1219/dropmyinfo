"""Generate local secrets without changing an existing installation."""
from pathlib import Path
import base64
import os
import secrets

root=Path(__file__).resolve().parents[1]/'.runtime'
root.mkdir(mode=0o700,exist_ok=True);root.chmod(0o700)
for name in ['db-admin-password','db-password','bootstrap','internal-key','local-gateway','encryption-key']:
    path=root/name
    if not path.exists():
        value=base64.urlsafe_b64encode(secrets.token_bytes(32)).decode() if name=='encryption-key' else secrets.token_urlsafe(36)
        fd=os.open(path,os.O_CREAT|os.O_EXCL|os.O_WRONLY,0o400)
        with os.fdopen(fd,'w') as f:f.write(value)
    # Compose file secrets must be readable by the non-root process. The parent
    # remains owner-only on the host; only explicitly mounted secrets are shared.
    path.chmod(0o444)
print('Local secrets ready. Existing secrets preserved. Bootstrap code: .runtime/bootstrap')
