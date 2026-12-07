"""Keep the personal Docker server on one assigned private IPv4 address.

No router, firewall, certificate trust, or public exposure settings are changed.
"""
import argparse
import ipaddress
import os
from pathlib import Path
import re
import subprocess
import tempfile

PRIVATE = tuple(ipaddress.ip_network(net) for net in ('10.0.0.0/8','172.16.0.0/12','192.168.0.0/16'))


def private(address):
    try:return any(ipaddress.ip_address(address) in net for net in PRIVATE)
    except ValueError:return False


def detect():
    output=subprocess.check_output(['/sbin/ifconfig'],text=True)
    interfaces={};name=''
    for line in output.splitlines():
        match=re.match(r'^([\w.]+):',line)
        if match:name=match.group(1)
        match=re.search(r'\binet (\d+\.\d+\.\d+\.\d+)\b',line)
        if match and name.startswith(('en','eth','wlan','bridge')) and private(match.group(1)):
            interfaces.setdefault(name,[]).append(match.group(1))
    preferred=None
    try:
        route=subprocess.check_output(['/sbin/route','-n','get','default'],text=True,stderr=subprocess.DEVNULL)
        match=re.search(r'interface:\s*(\S+)',route)
        if match:preferred=next(iter(interfaces.get(match.group(1),[])),None)
    except (OSError,subprocess.CalledProcessError):pass
    addresses=[ip for values in interfaces.values() for ip in values]
    return addresses,preferred or next(iter(interfaces.get('en0',addresses)),None)


def configure(path,addresses,preferred=None,check=False):
    path=Path(path)
    original=path.read_text() if path.exists() else ''
    settings=dict(line.split('=',1) for line in original.splitlines() if '=' in line and not line.startswith('#'))
    if settings.get('DMI_ACCESS_MODE')=='tailscale':
        origin=settings.get('TAILSCALE_ORIGIN','')
        label=r'[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?'
        if not re.fullmatch(rf'https://{label}\.{label}\.ts\.net',origin) or settings.get('APP_ORIGIN')!=origin:
            raise ValueError('Tailscale 접속 주소 설정이 일치하지 않습니다. LAN 주소로 자동 변경하지 않습니다.')
        return {'changed':False,'origin':origin}
    current=settings.get('LAN_BIND_IP','127.0.0.1')
    if current=='127.0.0.1':
        return {'changed':False,'origin':settings.get('APP_ORIGIN','https://127.0.0.1:8443')}
    available=[address for address in addresses if private(address)]
    address=current if current in available else preferred if preferred in available else next(iter(available),None)
    if not address:raise ValueError('연결된 내부 네트워크의 사설 IPv4 주소를 찾지 못했습니다. Wi-Fi 연결을 확인하세요.')
    values={'LAN_BIND_IP':address,'APP_HOST':address,'APP_ORIGIN':f'https://{address}:8443'}
    changed=any(settings.get(key)!=value for key,value in values.items())
    if changed and not check:
        runtime=path.parent/'.runtime';runtime.mkdir(mode=0o700,exist_ok=True)
        backup=runtime/'network-config.previous.env';backup.write_text(original);backup.chmod(0o600)
        lines=[];written=set()
        for line in original.splitlines():
            key=line.partition('=')[0]
            if key in values:lines.append(key+'='+values[key]);written.add(key)
            else:lines.append(line)
        lines.extend(key+'='+value for key,value in values.items() if key not in written)
        temp=None
        try:
            with tempfile.NamedTemporaryFile(mode='w',dir=path.parent,prefix='.env-network-',delete=False) as f:
                temp=Path(f.name);f.write('\n'.join(lines)+'\n');f.flush();os.fsync(f.fileno())
            temp.chmod(0o600);os.replace(temp,path)
        finally:
            if temp:temp.unlink(missing_ok=True)
    return {'changed':changed,'origin':values['APP_ORIGIN']}


def main():
    parser=argparse.ArgumentParser();parser.add_argument('--check',action='store_true')
    args=parser.parse_args()
    try:
        addresses,preferred=detect()
        result=configure(Path(__file__).resolve().parents[1]/'.env',addresses,preferred,check=args.check)
    except (ValueError,OSError,subprocess.CalledProcessError) as error:
        parser.exit(1,str(error)+'\n')
    if args.check and result['changed']:
        parser.exit(1,'맥북 주소가 바뀌었습니다. ./scripts/dmi start 로 접속 설정을 갱신하세요.\n')
    if result['changed']:print('맥북의 현재 사설 주소로 접속 설정을 갱신했습니다. 이전 설정은 .runtime/network-config.previous.env 에 보관했습니다.')
    print('접속 주소: '+result['origin'])


if __name__=='__main__':main()
