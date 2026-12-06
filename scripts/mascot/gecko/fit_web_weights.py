"""Fit four nonnegative skin weights to approved pose samples, per vertex.

Unlike dropping small weights, this searches the original bone combinations and
fits their relative contribution. No new influencing bones are introduced.
"""
import itertools
import numpy as np
import bpy

def fit(obj, sample_matrices, targets):
    bone_names = list(obj.vertex_groups.keys())
    rig = bpy.data.objects['Armature']
    co = np.array([v.co[:] for v in obj.data.vertices])
    groups = {}
    for v in obj.data.vertices:
        influences = tuple(sorted(g.group for g in v.groups if g.weight > 1e-7))
        if len(influences) > 4: groups.setdefault(influences, []).append(v.index)
    for influences, indices in groups.items():
        ids = np.array(indices)
        points = np.concatenate([co[ids], np.ones((len(ids), 1))], axis=1)
        # Use the original object matrix at each frame, including any parenting.
        x = np.stack([np.stack([points @ mats[bone_names[g]].T for g in influences], axis=-1)
                      for mats in sample_matrices], axis=1)[:, :, :3, :].reshape(len(ids), -1, len(influences))
        y = np.stack([t[ids] for t in targets], axis=1).reshape(len(ids), -1)
        best = np.full(len(ids), np.inf); result = np.zeros((len(ids), len(influences)))
        # At most 11 choose 4 combinations; small, batched 3x3 solves.
        for combo in itertools.combinations(range(len(influences)), 4):
            design = x[:, :, combo]
            base = design[:, :, 3]
            d = design[:, :, :3]-base[:, :, None]
            gram = np.einsum('nfi,nfj->nij', d, d)
            rhs = np.einsum('nfi,nf->ni', d, y-base)
            coeff = np.einsum('nij,nj->ni', np.linalg.pinv(gram, rcond=1e-8), rhs)
            w = np.column_stack([coeff, 1-coeff.sum(axis=1)])
            w = np.maximum(w, 0); w /= np.maximum(w.sum(axis=1, keepdims=True), 1e-20)
            error = (np.einsum('nfk,nk->nf', design, w)-y).reshape(len(ids), -1, 3)
            cost = np.linalg.norm(error, axis=2).max(axis=1)
            better = cost < best
            result[better] = 0
            for k, c in enumerate(combo): result[better, c] = w[better, k]
            best[better] = cost[better]
        for j, vi in enumerate(ids):
            for g in influences: obj.vertex_groups[g].remove([int(vi)])
            for k, g in enumerate(influences):
                if result[j, k] > 1e-7: obj.vertex_groups[g].add([int(vi)], float(result[j, k]), 'REPLACE')
    return sum(len(v) for v in groups.values())
