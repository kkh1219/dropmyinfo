from pathlib import Path
import importlib.util
import pytest

spec=importlib.util.spec_from_file_location('configure_network',Path(__file__).resolve().parents[1]/'scripts/configure_network.py')
network=importlib.util.module_from_spec(spec)
spec.loader.exec_module(network)


def config(tmp_path,address='172.20.10.10'):
    p=tmp_path/'.env'
    p.write_text(f'# Personal server\nLAN_BIND_IP={address}\nAPP_HOST={address}\nAPP_ORIGIN=https://{address}:8443\nUNRELATED=keep-me\n')
    return p


def test_stale_ip_is_updated_atomically_and_previous_configuration_preserved(tmp_path):
    p=config(tmp_path);old=p.read_bytes()
    result=network.configure(p,['10.9.182.229'],'10.9.182.229')
    assert result['changed'] is True
    assert result['origin']=='https://10.9.182.229:8443'
    assert all(f'{key}={value}' in p.read_text() for key,value in {'LAN_BIND_IP':'10.9.182.229','APP_HOST':'10.9.182.229','APP_ORIGIN':'https://10.9.182.229:8443','UNRELATED':'keep-me'}.items())
    assert (tmp_path/'.runtime/network-config.previous.env').read_bytes()==old
    assert '# Personal server' in p.read_text()


def test_current_private_binding_is_preserved(tmp_path):
    p=config(tmp_path,'192.168.1.12');old=p.read_bytes()
    assert network.configure(p,['192.168.1.12','10.0.0.7'],'10.0.0.7')['changed'] is False
    assert p.read_bytes()==old


def test_explicit_loopback_installation_stays_loopback(tmp_path):
    p=config(tmp_path,'127.0.0.1');old=p.read_bytes()
    assert network.configure(p,['10.0.0.7'],'10.0.0.7')['changed'] is False
    assert p.read_bytes()==old


@pytest.mark.parametrize('address',['0.0.0.0','8.8.8.8','169.254.1.5','224.0.0.1'])
def test_unsafe_or_non_lan_address_cannot_be_selected(tmp_path,address):
    p=config(tmp_path);old=p.read_bytes()
    with pytest.raises(ValueError):network.configure(p,[address],address)
    assert p.read_bytes()==old


def test_check_only_reports_mismatch_without_writing(tmp_path):
    p=config(tmp_path);old=p.read_bytes()
    result=network.configure(p,['10.0.0.7'],'10.0.0.7',check=True)
    assert result['changed'] is True and p.read_bytes()==old


def test_tailscale_origin_survives_wifi_change_and_no_lan(tmp_path):
    p=config(tmp_path)
    p.write_text(p.read_text()+'DMI_ACCESS_MODE=tailscale\nTAILSCALE_ORIGIN=https://macbookpro.tail1234.ts.net\n')
    p.write_text(p.read_text().replace('APP_ORIGIN=https://172.20.10.10:8443',
                                    'APP_ORIGIN=https://macbookpro.tail1234.ts.net'))
    original=p.read_bytes()
    for addresses in ([], ['10.9.182.229']):
        assert network.configure(p,addresses)=={'changed':False,'origin':'https://macbookpro.tail1234.ts.net'}
        assert p.read_bytes()==original


def test_tailscale_origin_mismatch_cannot_fall_back_to_lan(tmp_path):
    p=config(tmp_path)
    p.write_text(p.read_text()+'DMI_ACCESS_MODE=tailscale\nTAILSCALE_ORIGIN=https://macbookpro.tail1234.ts.net\n')
    original=p.read_bytes()
    with pytest.raises(ValueError):network.configure(p,['10.9.182.229'])
    assert p.read_bytes()==original
