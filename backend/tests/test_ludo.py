import pytest
from app.ludo import HOUSE, LAST, TRACK, Ludo, absolute

def table(*dice):
    """Masă cu 2 jucători (locurile 0 și 1) și zarul dat, în ordine."""
    game = Ludo("tropical")
    game.join(1, "Ana"); game.join(2, "Bogdan")
    game.start()
    queue = list(dice)
    game.roll = lambda: queue.pop(0)
    return game

def test_board_geometry_is_symmetric():
    assert [absolute(seat, 0) for seat in range(4)] == [0, 10, 20, 30]
    assert absolute(1, 35) == 5 and absolute(3, 15) == 5

def test_one_roll_per_turn_exit_only_with_six_and_six_rolls_again():
    game = table(2, 3)
    game.do_roll(0)
    assert game.turn == 1 and game.phase == "roll"     # o singură aruncare: fără 6 trece rândul
    game.do_roll(1)
    assert game.turn == 0
    game.roll = lambda: 6
    game.do_roll(0)
    assert game.phase == "move" and game.legal == [0]   # obligat să scoată un pion
    game.do_move(0, 0)
    assert game.pawns[0][0] == 0 and game.turn == 0 and game.phase == "roll"  # la 6 mai dă o dată
    game.roll = lambda: 4
    game.do_roll(0); game.do_move(0, 0)
    assert game.turn == 1                               # fără 6 se termină tura

def test_start_square_must_be_cleared_and_own_pawn_blocks():
    game = table()
    game.pawns[0] = [0, 5, HOUSE, HOUSE]
    assert game.legal_moves(0, 3) == [0]                   # pionul de pe start trebuie mutat
    game.pawns[0] = [0, 3, HOUSE, HOUSE]
    assert game.target(0, 0, 3) is None                     # nu poate ateriza pe propriul pion
    assert game.legal_moves(0, 3) == [1]
    assert game.legal_moves(0, 6) == [0]                     # cu 6 nu poate scoate (startul e ocupat de el): întâi eliberează startul
    game.pawns[0] = [12, 3, HOUSE, HOUSE]
    assert game.legal_moves(0, 6) == [2]                     # startul liber: cu 6 e obligat să scoată

def test_capture_sends_opponent_home():
    game = table(4)
    game.pawns[0] = [6, HOUSE, HOUSE, HOUSE]
    game.pawns[1] = [(absolute(0, 10) - 10) % TRACK, HOUSE, HOUSE, HOUSE]   # pionul advers stă exact unde ajunge Ana cu 4
    assert absolute(1, game.pawns[1][0]) == absolute(0, 10)
    game.do_roll(0)
    game.do_move(0, 0)
    assert game.pawns[0][0] == 10 and game.pawns[1][0] == HOUSE and "Nu te supăra" in game.log[-1]

def test_finish_needs_exact_roll_and_no_jumping_and_win():
    game = table()
    game.pawns[0] = [LAST, 41, 38, HOUSE]
    assert game.target(0, 2, 6) is None          # 38+6 = 44 > 43: depășește
    assert game.target(0, 2, 3) is None          # ținta 41 e ocupată de propriul pion
    game.pawns[0] = [LAST, 40, 38, HOUSE]
    assert game.target(0, 2, 3) is None          # 38 -> 41 ar sări peste pionul de pe 40: interzis pe final
    game.pawns[0] = [LAST, 41, 38, HOUSE]
    assert game.target(0, 2, 2) == 40             # 40 e liber
    assert game.target(0, 1, 1) == 42             # 42 liber
    assert game.target(0, 1, 2) is None           # 43 ocupat
    game.pawns[0] = [LAST, 42, 41, 39]
    game.roll = lambda: 1
    game.do_roll(0)
    game.do_move(0, 3)
    assert game.status == "finished" and game.winner == 0 and "câștigat" in game.log[-1]

def test_stuck_detection_and_auto_play():
    game = table(5)
    game.pawns[0] = [LAST, 42, HOUSE, HOUSE]
    assert game.stuck(0)
    game.pawns[0] = [LAST, 41, HOUSE, HOUSE]
    assert not game.stuck(0)                       # pionul de pe 41 se mai poate mișca
    game.pawns[0] = [20, 3, HOUSE, HOUSE]
    game.auto(); game.auto()                       # dă cu zarul și mută singur
    assert game.pawns[0][0] == 25 and game.turn == 1

def test_lobby_rules():
    game = Ludo("nu-exista")
    assert game.theme == "tropical"
    game.join(1, "Ana")
    with pytest.raises(ValueError):
        game.start()                               # minim 2 jucători
    with pytest.raises(ValueError):
        game.join(1, "Ana")
    for user in (2, 3, 4):
        game.join(user, f"J{user}")
    with pytest.raises(ValueError):
        game.join(5, "Al cincilea")
    game.start()
    with pytest.raises(ValueError):
        game.do_roll(1)                            # nu e rândul locului 1

def test_stars_are_safe_and_can_be_shared():
    from app.ludo import SAFE
    game = table(4, 2)
    star = 8                                              # steluța de pe latura Anei (pasul 8 = poziția 8)
    assert absolute(0, star) in SAFE
    game.pawns[0] = [4, HOUSE, HOUSE, HOUSE]
    game.pawns[1] = [(star - 10) % TRACK, HOUSE, HOUSE, HOUSE]   # Bogdan stă pe steluță
    game.do_roll(0)
    game.do_move(0, 0)                                    # Ana ajunge pe aceeași steluță
    assert game.pawns[0][0] == star and game.pawns[1][0] != HOUSE and "steluță" in game.log[-1]
    assert len(game.occupants(star)) == 2                 # stau împreună
    # Pe o căsuță obișnuită, același lucru îl trimite acasă.
    game2 = table(4)
    game2.pawns[0] = [2, HOUSE, HOUSE, HOUSE]
    game2.pawns[1] = [(6 - 10) % TRACK, HOUSE, HOUSE, HOUSE]
    game2.do_roll(0); game2.do_move(0, 0)
    assert game2.pawns[1][0] == HOUSE
    # Propriul pion blochează și pe steluță.
    game3 = table()
    game3.pawns[0] = [star, 5, HOUSE, HOUSE]
    assert game3.target(0, 1, 3) is None
