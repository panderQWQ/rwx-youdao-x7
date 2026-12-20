#include "game.h"
#include <stdio.h>
#include <stdint.h>
static uint32_t fb[960*266];
int main(void){
  game_init(960,266);
  game_tap(480,206);
  game_tap(300,60);   /* click empty -> clear */
  game_render(fb,960);
  printf("--- after start (no selection) ---\n");
  game_debug_dump();
  /* select HQ by tapping it: HQ at (90,196-?) */
  game_tap(90,196);
  game_render(fb,960);
  printf("--- after selecting HQ ---\n");
  game_debug_dump();
  return 0;
}
