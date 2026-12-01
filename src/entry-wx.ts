import { GameController } from './game/state';
import { WxPlatformAdapter } from './platform/wx-adapter';

const adapter = new WxPlatformAdapter();
const game = new GameController(adapter);
game.start();
