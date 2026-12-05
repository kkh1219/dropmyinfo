from datetime import datetime, timedelta, timezone
from dropmyinfo.bootstrap.api import create_app
from dropmyinfo.domain.rules import AppError

def test_expired_backup_lease_recovers_after_api_restart(owner):
    c = owner.app_container
    backup = c.backups.create()
    job = c.repo.claim(['BACKUP'], 'interrupted-process')
    assert job['id'] == backup['id']
    c.repo.kv_set('maintenance', True)
    c.repo.update('jobs', job['id'], {'lease_until':datetime.now(timezone.utc)-timedelta(minutes=2)})
    # Reconstruct the application without resetting the existing database.
    restarted = create_app(c.cfg, testing=False).state.container
    try:
        progressed = restarted.maintenance.run_once()
        assert progressed and restarted.repo.kv_get('maintenance') is False, 'Persisted maintenance flag prevents expired backup lease from being reclaimed after restart'
    finally:
        restarted.repo.close()


def test_scheduled_backup_enforces_retention_after_success(owner):
    c = owner.app_container
    settings = c.library.settings()
    c.library.update_settings({'expected_version':settings['version'],'backup_hour':0,'backup_retention':1})
    old = c.backups.create()
    c.maintenance.run_once()
    assert c.repo.kv_get('backup:'+old['id'])['state'] == 'READY'
    c.maintenance.schedule()
    assert c.maintenance.run_once()
    ready = [r['value'] for r in c.repo.list('settings_and_operations') if r['id'].startswith('backup:') and r['value'].get('state') == 'READY']
    assert len(ready) == 1, f'Retention=1 but {len(ready)} completed ZIP backups remain'


def test_keyword_search_paginates_all_matching_documents(owner):
    c = owner.app_container
    for index in range(105):
        c.library.capture('text', f'검토키워드 문서 {index}', idempotency_key=f'review-search-{index}', ai_allowed=False)
    assert c.library.documents(limit=100)['total'] == 105
    found = []
    cursor = 0
    while True:
        result = c.library.search('검토키워드', cursor=cursor, limit=40)
        found.extend(row['id'] for row in result['items'])
        if result['next_cursor'] is None:
            break
        cursor = result['next_cursor']
    assert len(set(found)) == 105, f'{len(set(found))}/105 matching documents reachable through search pagination'


def test_live_maintenance_lock_is_never_cleared(owner):
    c=owner.app_container
    with c.repo.maintenance_lock():
        c.repo.kv_set('maintenance',True)
        assert c.maintenance.run_once() is False
        assert c.repo.kv_get('maintenance') is True
    assert c.backups.recover_interrupted() is True
    assert c.repo.kv_get('maintenance') is False


def test_failed_replacement_preserves_last_verified_backup(owner,monkeypatch):
    c=owner.app_container
    settings=c.library.settings()
    c.library.update_settings({'expected_version':settings['version'],'backup_retention':1})
    first=c.backups.create();assert c.maintenance.run_once()
    path=c.backups.root/(first['id']+'.zip')
    original=path.read_bytes()
    def fail(*args,**kwargs):raise AppError('BACKUP_CHECKSUM',status=422)
    monkeypatch.setattr(c.backups,'validate',fail)
    second=c.backups.create();assert c.maintenance.run_once()
    assert c.repo.kv_get('backup:'+second['id'])['state']=='FAILED'
    assert c.repo.kv_get('backup:'+first['id'])['state']=='READY'
    assert path.read_bytes()==original
    assert c.repo.kv_get('maintenance') is False


def test_restore_holds_maintenance_through_original_staging(owner,monkeypatch):
    import io
    c=owner.app_container
    c.library.capture('text','복원 중 잠금 유지',idempotency_key='restore-lock',ai_allowed=False)
    b=c.backups.create();c.backups.build(b['id'])
    restore=c.backups.upload(io.BytesIO((c.backups.root/(b['id']+'.zip')).read_bytes()))
    original_stage=c.library.blobs.stage
    observed=[]
    def checked_stage(*args,**kwargs):
        observed.append(c.repo.kv_get('maintenance'))
        assert c.backups.recover_interrupted() is False
        return original_stage(*args,**kwargs)
    monkeypatch.setattr(c.library.blobs,'stage',checked_stage)
    result=c.backups.activate(restore['id'],restore['nonce'])
    assert result['state']=='ACTIVE' and observed==[True]
    assert c.repo.kv_get('maintenance') is False


def test_killed_backup_process_releases_lock_and_recovers(owner):
    import dataclasses,json,selectors,subprocess,sys,time
    c=owner.app_container
    backup=c.backups.create()
    script='''import json,signal,sys
from datetime import datetime,timedelta,timezone
from dropmyinfo.bootstrap.api import create_app
from dropmyinfo.bootstrap.config import Config
c=create_app(Config(**json.loads(sys.stdin.readline()))).state.container
job=c.repo.claim(['BACKUP'],'crash-regression-child')
c.repo.update('jobs',job['id'],{'lease_until':datetime.now(timezone.utc)-timedelta(seconds=1)})
with c.backups.exclusive():
    print('LOCKED',flush=True)
    signal.pause()
'''
    process=subprocess.Popen([sys.executable,'-c',script],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True)
    try:
        process.stdin.write(json.dumps(dataclasses.asdict(c.cfg),default=str)+'\n');process.stdin.flush()
        with selectors.DefaultSelector() as selector:
            selector.register(process.stdout,selectors.EVENT_READ)
            assert selector.select(timeout=10),'Child did not reach protected backup phase'
        assert process.stdout.readline().strip()=='LOCKED'
        assert c.backups.recover_interrupted() is False
        process.terminate();process.wait(timeout=5)
        deadline=time.monotonic()+5
        while not c.maintenance.run_once() and time.monotonic()<deadline:time.sleep(.05)
        assert c.repo.kv_get('backup:'+backup['id'])['state']=='READY'
        assert c.repo.kv_get('maintenance') is False
    finally:
        if process.poll() is None:process.kill();process.wait(timeout=5)
