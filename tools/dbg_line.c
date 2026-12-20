#include "game.h"
#include <stdio.h>
#include <stdint.h>
static uint32_t fb[960*266];
int main(void){
  game_init(960,266);
  game_tap(480,206);
  game_tap(892,116);
  game_tap(300,90);
  game_tap(300,90);
  game_tap(600,90);
  game_render(fb,960);
  game_debug_dump();
  return 0;
}
