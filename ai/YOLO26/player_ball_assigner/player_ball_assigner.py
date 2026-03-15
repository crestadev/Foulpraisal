import sys
from pathlib import Path

_YOLO26_DIR = Path(__file__).resolve().parent.parent
if str(_YOLO26_DIR) not in sys.path:
    sys.path.insert(0, str(_YOLO26_DIR))

from utils import get_center_of_bbox, measure_distance


class PlayerBallAssigner:
    def __init__(self, max_player_ball_distance=70):
        self.max_player_ball_distance = max_player_ball_distance

    def assign_ball_to_player(self, players, ball_bbox):
        ball_position = get_center_of_bbox(ball_bbox)

        minimum_distance = float('inf')
        assigned_player = -1

        for player_id, player in players.items():
            player_bbox = player['bbox']

            # Use bottom-left and bottom-right corners of player bbox
            # to measure distance to ball (feet area)
            distance_left = measure_distance(
                (player_bbox[0], player_bbox[3]), ball_position
            )
            distance_right = measure_distance(
                (player_bbox[2], player_bbox[3]), ball_position
            )
            distance = min(distance_left, distance_right)

            if distance < self.max_player_ball_distance and distance < minimum_distance:
                minimum_distance = distance
                assigned_player = player_id

        return assigned_player
