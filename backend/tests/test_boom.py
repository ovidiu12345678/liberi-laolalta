import pytest
from app.boom import FUSE, MAPS, ROUND_SECONDS, SPAWNS, SPIRAL, H, W, Boom

class Clock:
    def __init__(self):
        self.now = 1000.0
    def __call__(self):
        return self.now

def game_with(players=2, map_key="clasic"):
    game = Boom("gradina", map_key)
    clock = Clock()
    game.clock = clock
    for index in range(players):
        game.join(index + 1, f"J{index + 1}")
    game.start()
    return game, clock

def empty(game):
    """Fără lăzi, ca testele să fie previzibile."""
    for y in range(H):
        for x in range(W):
            if game.grid[y][x] == "+":
                game.grid[y][x] = "."
    game.hidden.clear()

def run(game, clock, seconds, step=0.05):
    for _ in range(int(seconds / step)):
        clock.now += step
        game.tick()

def test_maps_are_well_formed_and_corners_are_free():
    for key, (_, _, rows) in MAPS.items():
        assert len(rows) == H and all(len(row) == W for row in rows), key
        assert all(row[0] == "#" and row[-1] == "#" for row in rows) and set(rows[0]) == {"#"} == set(rows[-1])
        for x, y in SPAWNS:
            assert rows[y][x] == "_", key
    assert len(SPIRAL) == (W - 2) * (H - 2) and len(set(SPIRAL)) == len(SPIRAL)

def test_spawn_area_never_gets_crates():
    for key in MAPS:
        for _ in range(5):
            game, _ = game_with(4, key)
            for x, y in SPAWNS:
                assert game.grid[y][x] == "."
            assert game.grid[1][2] == "." and game.grid[2][1] == "."

def test_moves_one_cell_per_step_and_walls_block():
    game, clock = game_with()
    empty(game)
    game.steer(0, "up")
    run(game, clock, 0.3)
    assert (game.players[0]["x"], game.players[0]["y"]) == (1, 1)    # perete deasupra
    game.steer(0, "right")
    run(game, clock, 0.24)
    assert game.players[0]["x"] == 2
    game.steer(0, None)
    run(game, clock, 1)
    assert game.players[0]["x"] == 2                                   # s-a oprit când a lăsat tasta

def test_quick_tap_still_moves_one_cell():
    game, clock = game_with()
    empty(game)
    game.steer(0, "down"); game.steer(0, None)
    run(game, clock, 0.5)
    assert game.players[0]["y"] == 2

def test_cross_explosion_breaks_first_crate_and_reveals_item():
    game, clock = game_with()
    empty(game)
    game.players[0]["fire"] = 3
    game.grid[1][3] = "+"; game.hidden[(3, 1)] = "fire"
    game.grid[1][4] = "+"
    game.drop(0)
    game.players[0]["x"], game.players[0]["y"] = 5, 3                  # la adăpost
    run(game, clock, FUSE + 0.1)
    assert game.grid[1][3] == "." and game.grid[1][4] == "+"          # flacăra se oprește în prima ladă
    assert game.items[(3, 1)] == "fire" and game.players[0]["alive"]

def test_blast_kills_and_last_alive_wins_the_round():
    game, clock = game_with()
    empty(game)
    game.drop(0)
    run(game, clock, FUSE + 1)
    assert not game.players[0]["alive"] and game.status == "round-over"
    assert game.round_winner == 1 and game.wins == [0, 1, 0, 0]
    run(game, clock, 4)
    assert game.status == "playing" and game.round == 2 and all(player["alive"] for player in game.players[:2])

def test_chain_reaction():
    game, clock = game_with()
    empty(game)
    p0 = game.players[0]
    game.drop(0)
    p0["bombs"] = 2
    p0["x"] = 3
    game.drop(0)                                        # a doua, la 2 căsuțe, în raza primei
    game.bombs[1]["at"] += 10                           # ar exploda mult mai târziu singură
    p0["x"], p0["y"] = 5, 3                             # la adăpost
    run(game, clock, FUSE + 0.1)
    assert game.bombs == []

def test_cannot_walk_through_bombs_but_can_leave_own():
    game, clock = game_with()
    empty(game)
    game.drop(0)
    game.steer(0, "right"); run(game, clock, 0.3); game.steer(0, "left"); run(game, clock, 0.5); game.steer(0, None)
    assert game.players[0]["x"] == 2                    # a plecat de pe pocnitoare, dar nu se mai poate întoarce pe ea

def test_bomb_limit_and_powerups():
    game, clock = game_with()
    empty(game)
    game.drop(0); game.players[0]["x"] = 2; game.drop(0)
    assert len(game.bombs) == 1                         # doar o pocnitoare la început
    game.items[(3, 1)] = "bomb"; game.items[(4, 1)] = "speed"
    game.steer(0, "right"); run(game, clock, 0.6); game.steer(0, None)
    player = game.players[0]
    assert player["bombs"] == 2 and player["speed"] == 1 and (3, 1) not in game.items

def test_kick_slides_bomb_until_obstacle():
    game, clock = game_with()
    empty(game)
    player = game.players[0]
    player["kick"] = True
    player["x"] = 3
    game.drop(0)
    player["x"] = 2
    game.steer(0, "right"); run(game, clock, 0.1); game.steer(0, None)
    run(game, clock, 1)
    assert game.bombs[0]["x"] == W - 2 and game.bombs[0]["y"] == 1    # a alunecat până la perete
    assert player["x"] == 2

def test_sudden_death_shrinks_from_the_edge():
    game, clock = game_with()
    empty(game)
    clock.now += ROUND_SECONDS
    run(game, clock, 0.25)
    assert game.grid[1][1] == "#" and not game.players[0]["alive"]

def test_draw_when_everyone_dies_together():
    game, clock = game_with()
    empty(game)
    for seat in (0, 1):
        game.players[seat]["x"], game.players[seat]["y"] = 5 + seat, 1
    game.players[0]["x"] = 4
    game.drop(1)
    run(game, clock, FUSE + 1)
    assert game.round_winner is None and game.wins == [0, 0, 0, 0]

def test_match_ends_at_three_wins_and_lobby_rules():
    game, clock = game_with()
    with pytest.raises(ValueError):
        game.join(9, "Târziu")
    for _ in range(3):
        empty(game)
        game.drop(0)
        run(game, clock, FUSE + 1)
        if game.status == "round-over":
            run(game, clock, 4)
    assert game.status == "finished" and game.winner == 1
    lonely = Boom()
    lonely.join(1, "Singur")
    with pytest.raises(ValueError):
        lonely.start()
