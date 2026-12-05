import { Body, Controller, Delete, Get, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';
import type { Request } from 'express';
import { AuthGuard, getAuthenticatedUser } from '../auth/auth.guard';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CollectionItemDto, CreateCollectionDto, FavouriteDto, UpdateCollectionDto } from './personal-data.dto';
import { PersonalDataService } from './personal-data.service';

class CollectionIdParam {
  @IsUUID()
  collectionId!: string;
}

type UserRequest = Request & { user?: AuthenticatedUser };

@ApiTags('user data')
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller('users/me')
export class PersonalDataController {
  constructor(private readonly data: PersonalDataService) {}

  @Get('favourites')
  listFavourites(@Req() request: UserRequest) {
    return this.data.listFavourites(getAuthenticatedUser(request).id);
  }

  @Post('favourites')
  addFavourite(@Req() request: UserRequest, @Body() dto: FavouriteDto) {
    return this.data.addFavourite(getAuthenticatedUser(request).id, dto);
  }

  @Delete('favourites/:countryCode')
  removeFavourite(@Req() request: UserRequest, @Param('countryCode') countryCode: string) {
    return this.data.removeFavourite(getAuthenticatedUser(request).id, countryCode.toUpperCase());
  }

  @Get('collections')
  listCollections(@Req() request: UserRequest) {
    return this.data.listCollections(getAuthenticatedUser(request).id);
  }

  @Post('collections')
  createCollection(@Req() request: UserRequest, @Body() dto: CreateCollectionDto) {
    return this.data.createCollection(getAuthenticatedUser(request).id, dto);
  }

  @Patch('collections/:collectionId')
  renameCollection(
    @Req() request: UserRequest,
    @Param() params: CollectionIdParam,
    @Body() dto: UpdateCollectionDto,
  ) {
    return this.data.renameCollection(getAuthenticatedUser(request).id, params.collectionId, dto);
  }

  @Post('collections/:collectionId/items')
  addCollectionItem(
    @Req() request: UserRequest,
    @Param() params: CollectionIdParam,
    @Body() dto: CollectionItemDto,
  ) {
    return this.data.addCollectionItem(getAuthenticatedUser(request).id, params.collectionId, dto);
  }

  @Delete('collections/:collectionId/items/:countryCode')
  removeCollectionItem(
    @Req() request: UserRequest,
    @Param() params: CollectionIdParam,
    @Param('countryCode') countryCode: string,
  ) {
    return this.data.removeCollectionItem(getAuthenticatedUser(request).id, params.collectionId, countryCode.toUpperCase());
  }

  @Delete('collections/:collectionId')
  deleteCollection(@Req() request: UserRequest, @Param() params: CollectionIdParam) {
    return this.data.deleteCollection(getAuthenticatedUser(request).id, params.collectionId);
  }
}
