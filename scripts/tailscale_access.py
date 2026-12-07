#!/usr/bin/env python3
"""Read-only readiness check. Does not install, log in, enable Serve, or edit .env."""
import json
import argparse
from pathlib import Path
import re
import shutil
import subprocess
import sys


def origin_from_status(status: dict) -> str:
    device = status.get('Self') or {}
    if status.get('BackendState') != 'Running' or device.get('Online') is not True:
        raise ValueError('Tailscale 설치 후 로그인하고 연결을 켜 주세요.')
    name = device.get('DNSName')
    if not isinstance(name, str):
        raise ValueError('Tailscale 기기 주소를 확인할 수 없습니다.')
    name = name.removesuffix('.')
    label = r'[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?'
    if len(name) > 253 or not re.fullmatch(rf'{label}\.{label}\.ts\.net', name):
        raise ValueError('유효한 Tailscale 전용 기기 주소가 필요합니다.')
    return f'https://{name}'


def main(argv=None, *, env_path=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check-config', action='store_true', help='Check selected access mode before server startup')
    args = parser.parse_args(argv)
    settings = {}
    if args.check_config:
        env = Path(env_path) if env_path is not None else Path(__file__).resolve().parents[1] / '.env'
        settings = dict(line.split('=', 1) for line in env.read_text().splitlines()
                        if '=' in line and not line.startswith('#')) if env.exists() else {}
        if settings.get('DMI_ACCESS_MODE', 'lan') == 'lan':
            return 0
        if settings.get('DMI_ACCESS_MODE') != 'tailscale':
            print('알 수 없는 접속 방식입니다. 서버를 변경하지 않습니다.', file=sys.stderr)
            return 1
    executable = shutil.which('tailscale')
    bundled = Path('/Applications/Tailscale.app/Contents/MacOS/Tailscale')
    if not executable and bundled.is_file():
        executable = str(bundled)
    if not executable:
        print('Tailscale이 설치되지 않았습니다. 공식 macOS 앱을 설치하고 로그인해 주세요.', file=sys.stderr)
        return 1
    try:
        result = subprocess.run([executable, 'status', '--json'], check=True,
                                capture_output=True, text=True, timeout=15)
        origin = origin_from_status(json.loads(result.stdout))
        if args.check_config and (settings.get('TAILSCALE_ORIGIN') != origin or settings.get('APP_ORIGIN') != origin
                                  or settings.get('COMPOSE_FILE') != 'compose.yaml:compose.tailscale.yaml'):
            raise ValueError('현재 Tailscale 기기와 저장된 접속 설정이 다릅니다. 서버를 변경하지 않습니다.')
    except (ValueError, subprocess.SubprocessError) as exc:
        # Do not echo raw CLI JSON: it can contain account and peer details.
        print(str(exc) if isinstance(exc, ValueError) else 'Tailscale 연결 상태를 읽지 못했습니다.', file=sys.stderr)
        return 1
    print(f'기기 연결 확인: {origin}')
    if not args.check_config:
        print('기기 연결 확인만 수행했습니다. HTTPS·접근 제한·화면 검증 후 접속 주소를 확정합니다.')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
