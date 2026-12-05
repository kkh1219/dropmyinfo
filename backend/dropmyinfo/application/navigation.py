from collections import Counter
from dropmyinfo.ports.contracts import Repository


class NavigationService:
    def __init__(self, repo: Repository):
        self.repo = repo

    def tree(self):
        docs = self.repo.document_metadata()
        groups = []
        topics = self.repo.list('topics') + [{'id': 'unclassified', 'name': '미분류'}]
        for topic in topics:
            subset = [d for d in docs if (not d['topic_ids'] if topic['id'] == 'unclassified' else topic['id'] in d['topic_ids'])]
            if not subset:
                continue
            counts = Counter(d['file_type'] for d in subset)
            groups.append({'id': topic['id'], 'name': topic['name'], 'count': len(subset), 'types': [{'file_type': kind, 'count': n} for kind, n in sorted(counts.items())]})
        return {'total': len(docs), 'groups': sorted(groups, key=lambda x: x['name'])}
