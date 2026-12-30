-- Casyno: each spin now adds 3.75 percent of its bet to the jackpot.
-- jackpot_units moves from thousandths to ten-thousandths of one money,
-- so odd bets stay exact and the stored jackpot keeps its value.
UPDATE casyno_jackpot SET jackpot_units = jackpot_units * 10;
