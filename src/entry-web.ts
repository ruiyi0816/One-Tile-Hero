import { GameController } from './game/state';
import { WebPlatformAdapter } from './platform/web-adapter';

const adapter = new WebPlatformAdapter('game-canvas', 'game-container');
const game = new GameController(adapter);
game.start();
