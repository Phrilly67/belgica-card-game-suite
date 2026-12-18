const symbols = ['✦', '◈', '✿', '☼', '♧', '❋'];
const grid = document.querySelector('#card-grid');
const movesOutput = document.querySelector('#moves-count');
const pairsOutput = document.querySelector('#pairs-count');
const statusOutput = document.querySelector('#game-status');
const resetButton = document.querySelector('#reset-button');

let firstCard = null;
let locked = false;
let moves = 0;
let matchedPairs = 0;
let hideTimer;

function shuffledDeck() {
  const deck = [...symbols, ...symbols];
  for (let index = deck.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [deck[index], deck[swapIndex]] = [deck[swapIndex], deck[index]];
  }
  return deck;
}

function updateScore() {
  movesOutput.textContent = String(moves);
  pairsOutput.textContent = `${matchedPairs} / ${symbols.length}`;
}

function finishTurn(secondCard) {
  moves += 1;
  const isMatch = firstCard.dataset.symbol === secondCard.dataset.symbol;

  if (isMatch) {
    firstCard.classList.add('is-matched');
    secondCard.classList.add('is-matched');
    firstCard.disabled = true;
    secondCard.disabled = true;
    matchedPairs += 1;
    statusOutput.textContent = matchedPairs === symbols.length ? `All pairs found in ${moves} moves!` : 'A pair — nicely spotted';
    firstCard = null;
    locked = false;
  } else {
    statusOutput.textContent = 'Not a pair — try again';
    const previousCard = firstCard;
    firstCard = null;
    locked = true;
    hideTimer = window.setTimeout(() => {
      hideCard(previousCard);
      hideCard(secondCard);
      locked = false;
    }, 850);
  }

  updateScore();
}

function revealCard(card) {
  if (locked || card.disabled || card === firstCard || card.classList.contains('is-revealed')) return;

  card.classList.add('is-revealed');
  card.setAttribute('aria-label', `Card: ${card.dataset.symbol}`);

  if (!firstCard) {
    firstCard = card;
    statusOutput.textContent = 'Choose another card';
    return;
  }

  finishTurn(card);
}

function hideCard(card) {
  card.classList.remove('is-revealed');
  card.setAttribute('aria-label', 'Hidden card');
}

function startGame() {
  window.clearTimeout(hideTimer);
  firstCard = null;
  locked = false;
  moves = 0;
  matchedPairs = 0;
  statusOutput.textContent = 'Find all six pairs';
  updateScore();

  grid.replaceChildren(...shuffledDeck().map((symbol, index) => {
    const card = document.createElement('button');
    card.className = 'card';
    card.type = 'button';
    card.dataset.symbol = symbol;
    card.setAttribute('aria-label', 'Hidden card');
    card.innerHTML = '<span class="card__back" aria-hidden="true"></span><span class="card__face" aria-hidden="true"></span>';
    card.querySelector('.card__face').textContent = symbol;
    card.addEventListener('click', () => revealCard(card));
    card.dataset.position = String(index + 1);
    return card;
  }));
}

resetButton.addEventListener('click', startGame);
startGame();
