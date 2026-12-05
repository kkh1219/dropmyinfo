"""Opt-in personal features. Add a trusted module, not runtime-loaded plugins."""
from datetime import datetime,timezone,timedelta
from dropmyinfo.domain.rules import AppError

EXPERIMENTS=(
    {'id':'rediscovery','title':'묻혀 있던 자료 다시 꺼내기','description':'저장한 지 오래된 실제 자료를 다시 보여줍니다.','status':'implemented','uses_ai':False,'default_enabled':False},
)
KEY='experiment-settings'

class ExperimentService:
    def __init__(self,repo,clock=None):
        self.repo=repo
        self.clock=clock or (lambda:datetime.now(timezone.utc))

    def catalog(self):
        saved=self.repo.kv_get(KEY,{'version':1,'flags':{}})
        flags={feature['id']:bool(saved['flags'].get(feature['id'],feature['default_enabled'])) for feature in EXPERIMENTS}
        return {'version':saved['version'],'flags':flags,'features':[dict(f) for f in EXPERIMENTS]}

    def configure(self,body):
        flags=body.get('flags')
        known={f['id'] for f in EXPERIMENTS}
        if not isinstance(flags,dict) or not flags or any(k not in known or type(v) is not bool for k,v in flags.items()):
            raise AppError('INVALID_EXPERIMENT','등록된 실험 기능의 켜짐·꺼짐 값만 변경할 수 있습니다.',422)
        with self.repo.transaction() as tx:
            tx.advisory(KEY)
            current=tx.kv_get(KEY,{'version':1,'flags':{}})
            if type(body.get('expected_version')) is not int or body['expected_version']!=current['version']:
                raise AppError('VERSION_CONFLICT','다른 기기에서 실험 설정이 바뀌었습니다. 다시 확인하세요.',409,current_version=current['version'])
            tx.kv_set(KEY,{'version':current['version']+1,'flags':{**current['flags'],**flags}})
            tx.emit('experiments.changed')
        return self.catalog()

    def rediscover(self,min_age_days=7,limit=6):
        if not self.catalog()['flags']['rediscovery']:
            raise AppError('FEATURE_DISABLED','실험실에서 이 기능을 켜주세요.',404)
        if type(min_age_days) is not int or not 0<=min_age_days<=36600 or type(limit) is not int or not 1<=limit<=20:
            raise AppError('INVALID_EXPERIMENT_FILTER','기간은 0~36600일, 개수는 1~20개를 선택하세요.',422)
        now=self.clock()
        docs=self.repo.rediscovery_candidates(now-timedelta(days=min_age_days),limit)
        items=[]
        for d in docs:
            age=max(0,(now-datetime.fromisoformat(d['created_at'])).days)
            items.append({**d,'age_days':age,'reason':f'저장한 지 {age}일이 지난 자료입니다.'})
        return {'items':items,'min_age_days':min_age_days,'uses_ai':False,'selection_method':'oldest_saved_first','note':'저장 날짜를 기준으로 고릅니다. 읽지 않았거나 중요하다고 추측하지 않습니다.'}
