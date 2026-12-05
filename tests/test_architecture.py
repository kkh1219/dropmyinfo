import ast
from pathlib import Path


def test_domain_and_application_are_framework_independent():
    banned={'fastapi','sqlalchemy','httpx','psycopg','requests','sentence_transformers'}
    for folder in ['domain','application','ports']:
        for p in Path('backend/dropmyinfo', folder).rglob('*.py'):
            for node in ast.walk(ast.parse(p.read_text())):
                imports=([n.name for n in node.names] if isinstance(node,ast.Import) else [node.module or ''] if isinstance(node,ast.ImportFrom) else [])
                assert not any(name.split('.')[0] in banned for name in imports), str(p)
