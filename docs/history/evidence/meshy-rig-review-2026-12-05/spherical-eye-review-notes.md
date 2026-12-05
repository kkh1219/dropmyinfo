# Spherical eyeball review

Source: user-saved gecko-manual-12-eyeball-centers.blend. Source SHA-256 remains d8dea74ca98c92a2a0ca88a6bba78731b89c0a788e8cbe2d5ca6c02ec8e39354. Original source is unchanged.

The user separated both eye caps and set their origins. The initial regression check found open geometric boundaries (L 146 edges, R 140 edges). A lofted backing passed closure checks but showed folded lower-edge shading in rendered rotation tests and was rejected for delivery. The delivered review uses regular spherical eyeballs with the original pupil and iris colors reprojected to packed 2048 x 2048 textures. Three tiny existing triangles left in the body within eye caps were transferred to the eye source before reprojection; all other body vertices, weights and surfaces are retained.

Dedicated Eye.L and Eye.R bones are parented to mixamorig:Head. Each eyeball is rigidly weighted to its matching eye bone. The file opens neutral in Pose Mode with both eye bones selected and Individual Origins as the transform pivot. No animation, cameras or review lights are added to the delivered file.

Validation: both globes are closed and manifold; each eye independently rotates +/-25 degrees around global Z and +/-15 around global X; body and opposite eye displacement are zero; rigid rotation error is below 0.000001 m. The native Blender rotate operator with both eye bones selected was exercised. Head rotation by 20 degrees preserves exact rigid eye following within 0.000001 m. Original user eye centers are retained. Six rendered views were inspected.

Tradeoff: eye caps were regularized to spheres, radially adjusting their front shape by at most 0.0084 m. Existing iris/pupil color was preserved through reprojection; this is not an exact preservation of the prior irregular eye surface or its normal map. Small cream/tan remnants along the lower white-eye color boundary remain for the user's requested later grouped facial polish.

This is an asset review checkpoint. Browser mouse tracking, export/integration, all lighting conditions and full 360-degree rotations are not complete. No app UI changed, so RWD-001 regression is not applicable to this asset-only change. No production deployment or AI service call was made.
