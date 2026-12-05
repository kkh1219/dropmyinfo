"""Owner-operated commands inside the API container; never takes an API key."""
import argparse
from datetime import datetime,timezone,timedelta
from dropmyinfo.bootstrap.config import Config
from dropmyinfo.adapters.auth import Vault

def main():
    p=argparse.ArgumentParser();sub=p.add_subparsers(dest='command',required=True)
    v=sub.add_parser('verify-cost');v.add_argument('--credits-disabled',action='store_true',required=True);v.add_argument('--auto-purchase-disabled',action='store_true',required=True);v.add_argument('--evidence',required=True)
    sub.add_parser('clear-cost-verification')
    args=p.parse_args();cfg=Config.from_env();vault=Vault(cfg.secrets_dir,cfg.encryption_key)
    if args.command=='clear-cost-verification':vault.remove('cost-policy');print('AI cost verification cleared.');return
    account=vault.read('account',{})
    if not account.get('client_id') or not account.get('access_token'):p.error('Connect ChatGPT from the MacBook first.')
    if len(args.evidence.strip())<10:p.error('Describe the actual included-plan-only verification, including credits and auto-purchase disabled.')
    vault.write('cost-policy',{'client_id':account['client_id'],'credits_disabled':args.credits_disabled,'auto_purchase_disabled':args.auto_purchase_disabled,'evidence':args.evidence[:2000],'verified_at':datetime.now(timezone.utc).isoformat(),'verified_until':(datetime.now(timezone.utc)+timedelta(hours=24)).isoformat()})
    print('Owner cost verification recorded for 24 hours. No inference request was sent.')
if __name__=='__main__':main()
