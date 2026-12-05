"""A continuous mouth/launch/retraction schedule, in the review's 30 fps frames."""


def ease(frame, start, end):
    if frame <= start:
        return 0.0, 0.0
    if frame >= end:
        return 1.0, 0.0
    t = (frame - start) / (end - start)
    return t ** 3 * (10 + t * (-15 + 6 * t)), 30 * t * t * (1 - t) ** 2 / (end - start)


def pose_at(frame):
    opening, opening_speed = ease(frame, 1, 10)
    closing, closing_speed = ease(frame, 18, 29)
    launch, launch_speed = ease(frame, 7, 10)
    returning, returning_speed = ease(frame, 11, 15)
    mouth = opening * (1 - closing)
    mouth_speed = opening_speed * (1 - closing) - opening * closing_speed
    reach = launch * (1 - returning)
    reach_speed = launch_speed * (1 - returning) - launch * returning_speed
    return mouth, reach, mouth_speed, reach_speed
