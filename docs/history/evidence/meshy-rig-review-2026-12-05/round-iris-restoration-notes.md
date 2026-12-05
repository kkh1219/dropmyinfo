# Round iris restoration review

Problem: the 13 checkpoint had complete spherical eye geometry but retained an iris and pupil texture clipped to the old eyelid opening. Whole-face previews hid this defect. User isolated the eyeballs and identified it. The raw texture and angular probes reproduced the failure before correction.

Correction: fit the intact black-pupil boundary on the sphere, use symmetric measured gaze axes, and define complete circular pupil and iris caps. Reuse an intact 90-degree sector of original brown iris fibers and mirror it into four quadrants. Restrict sampling to the inner brown-fiber band and interpolate clipped white contamination within that reference band. This prevents old eyelid-shaped fragments or painted highlights from being duplicated. Use actual Principled/coat reflections for catchlights. Both eyes share pupil and iris angular radii, with mirrored gaze directions.

No geometry, UV coordinates, split normals, skin weights, object transforms, parent relationships or bone rest transforms changed relative to the 13 checkpoint; mesh/rig hashes match. Source 12 and source 13 files are preserved. The new file contains packed textures and opens neutral in Pose Mode with both eye bones selected.

Validation: 1440 directions around each pupil and iris were sampled. The old texture failed full-circle color coverage under those probe criteria; the new pupil and iris both cover every direction and sclera outside the iris is white. Both globes remain closed and manifold. Independent +/-25-degree yaw and +/-15-degree pitch preserve the other eye and body; native dual-eye rotation and 20-degree head following pass. On-axis isolated left and right eyeball renders, eye-only pair rotation renders, whole-face rotations and an oblique view were inspected after correction. Oblique projection naturally makes circles look elliptical; no missing texture sectors should reappear.

This is a review asset for the eye texture correction. Eyelid/socket edge polish and real browser mouse tracking remain separate work. No application screen was changed; responsive regression is not applicable. No deployment or AI image-generation/service call was made.
