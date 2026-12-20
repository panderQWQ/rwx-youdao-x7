#include "game.h"
#include <stdio.h>
#include <stdint.h>
static uint32_t fb[960*266];
int main(void){
  game_init(960,266);
  game_tap(480,206);            /* start sandbox */
  /* put a building in the way: building tab -> card 2 (turret) */
  game_tap(872+66+11, 76);
  game_tap(892, 100);
  game_tap(300, 110);           /* turret at center */
  /* pick a tank and order it to the other side of the turret */
  game_tap(872+11, 76);         /* land tab */
  game_tap(892, 100);
  game_tap(200, 110);
  game_debug_dump();
  game_tap(200,110);            /* select the tank */
  game_tap(500,110);            /* move across the turret */
  for(int i=0;i<600;i++) game_update(1/60.0f);
  game_debug_dump();
  return 0;
}
