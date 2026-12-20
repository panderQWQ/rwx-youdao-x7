#include "game.h"
#include <stdio.h>
#include <stdint.h>
static uint32_t fb[960*266];
int main(void){
  game_init(960,266);
  game_render(fb,960);
  printf("px0=%08x center=%08x\n", fb[0], fb[266*100+480]);
  return 0;
}
