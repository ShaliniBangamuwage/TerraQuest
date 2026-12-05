import { ServiceUnavailableException } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { AiRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AiService } from './ai.service';
import { CountryToolsService } from './country-tools.service';
import { CountriesService } from '../countries/countries.service';

describe('AiService', () => {
  let module: TestingModule;
  let service: AiService;
  const prisma = {
    aiConversation: {
      create: jest.fn(),
      findFirst: jest.fn(),
      update: jest.fn(),
    },
    aiMessage: {
      create: jest.fn(),
      findMany: jest.fn(),
    },
    userPreference: { findUnique: jest.fn() },
    $transaction: jest.fn(),
  };
  const config = { get: jest.fn() };
  const countryTools = {};

  beforeEach(async () => {
    jest.clearAllMocks();
    module = await Test.createTestingModule({
      providers: [
        AiService,
        { provide: PrismaService, useValue: prisma },
        { provide: ConfigService, useValue: config },
        { provide: CountryToolsService, useValue: countryTools },
        { provide: CountriesService, useValue: {} },
      ],
    }).compile();
    service = module.get(AiService);
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await module.close();
  });

  it('reports an unavailable AI provider so the client can switch to its labelled local fallback', async () => {
    config.get.mockImplementation((key: string) => key === 'GROQ_API_KEY' ? undefined : undefined);
    const providerRequest = jest.spyOn(global, 'fetch');

    await expect(service.chat('user-id', { message: 'Suggest a country' }))
      .rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(providerRequest).not.toHaveBeenCalled();
    expect(prisma.aiConversation.create).not.toHaveBeenCalled();
  });

  it('uses a mocked Groq response and persists the generated answer', async () => {
    config.get.mockImplementation((key: string, fallback?: string) => (
      key === 'GROQ_API_KEY' ? 'test-only-key' : fallback
    ));
    prisma.aiConversation.create.mockResolvedValue({ id: 'conversation-id' });
    prisma.aiMessage.create.mockResolvedValue({});
    prisma.aiMessage.findMany.mockResolvedValue([{ role: AiRole.USER, content: 'Suggest a country' }]);
    prisma.userPreference.findUnique.mockResolvedValue({ preferences: { theme: 'dark' } });
    prisma.aiConversation.update.mockResolvedValue({});
    prisma.$transaction.mockResolvedValue([]);
    const providerRequest = jest.spyOn(global, 'fetch').mockResolvedValue(new Response(JSON.stringify({
      choices: [{ message: { role: 'assistant', content: 'I can help plan a grounded expedition.' } }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }));

    const result = await service.chat('user-id', {
      message: 'Suggest a country',
      context: 'Travel reel: Kyoto, Japan',
    });

    expect(result).toMatchObject({
      conversationId: 'conversation-id',
      reply: 'I can help plan a grounded expedition.',
      mode: 'online',
    });
    expect(providerRequest).toHaveBeenCalledTimes(1);
    expect(providerRequest.mock.calls[0][1]?.headers).toMatchObject({
      Authorization: 'Bearer test-only-key',
    });
    const requestBody = JSON.parse(String(providerRequest.mock.calls[0][1]?.body)) as {
      messages: { role: string; content?: string }[];
    };
    expect(requestBody.messages.some(message => message.content?.includes('Travel reel: Kyoto, Japan'))).toBe(true);
    expect(prisma.aiMessage.create).toHaveBeenCalledTimes(2);
  });
});
