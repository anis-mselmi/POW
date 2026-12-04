import hashlib

BUCKETS = 100


def stable_bucket(user_id: int) -> int:
    return int(hashlib.sha256(str(user_id).encode()).hexdigest(), 16) % BUCKETS


def routes_to_model(user_id: int, traffic_percent: int) -> bool:
    return stable_bucket(user_id) < max(0, min(100, traffic_percent))
