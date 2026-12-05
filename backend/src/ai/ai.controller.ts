import { Body, Controller, Delete, Get, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';
import type { Request } from 'express';
import { AuthGuard, getAuthenticatedUser } from '../auth/auth.guard';
import type { AuthenticatedUser } from '../auth/auth.types';
import { AiService } from './ai.service';
import { ChatDto, CreateConversationDto, CurrencyConversionDto } from './ai.dto';
import { CountryToolsService } from './country-tools.service';

class ConversationIdParam {
  @IsUUID()
  conversationId!: string;
}

type AiRequest = Request & { user?: AuthenticatedUser };

@ApiTags('TerraMind')
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller('ai')
export class AiController {
  constructor(
    private readonly ai: AiService,
    private readonly countryTools: CountryToolsService,
  ) {}

  @Get('currency')
  convertCurrency(@Query() query: CurrencyConversionDto) {
    return this.countryTools.convertCurrency(Number(query.amount), query.from, query.to);
  }

  @Get('conversations')
  listConversations(@Req() request: AiRequest) {
    return this.ai.listConversations(getAuthenticatedUser(request).id);
  }

  @Post('conversations')
  createConversation(@Req() request: AiRequest, @Body() dto: CreateConversationDto) {
    return this.ai.createConversation(getAuthenticatedUser(request).id, dto);
  }

  @Get('conversations/:conversationId')
  getConversation(@Req() request: AiRequest, @Param() params: ConversationIdParam) {
    return this.ai.getConversation(getAuthenticatedUser(request).id, params.conversationId);
  }

  @Delete('conversations/:conversationId')
  deleteConversation(@Req() request: AiRequest, @Param() params: ConversationIdParam) {
    return this.ai.deleteConversation(getAuthenticatedUser(request).id, params.conversationId);
  }

  @Post('chat')
  chat(@Req() request: AiRequest, @Body() dto: ChatDto) {
    return this.ai.chat(getAuthenticatedUser(request).id, dto);
  }
}
