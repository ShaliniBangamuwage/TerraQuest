import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthGuard, getAuthenticatedUser } from '../auth/auth.guard';
import type { AuthenticatedUser } from '../auth/auth.types';
import {
  CreateEmergencyContactDto,
  CreateExpenseDto,
  CreateSavedPlaceDto,
  CreateTravelJournalEntryDto,
  CreateTripDto,
  UpdateEmergencyContactDto,
  UpdateTravelJournalEntryDto,
  UpdateTripDto,
} from './travel.dto';
import { TravelService } from './travel.service';

type UserRequest = Request & { user?: AuthenticatedUser };

@ApiTags('travel')
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller('travel')
export class TravelController {
  constructor(private readonly travel: TravelService) {}

  @Get('trips')
  trips(@Req() request: UserRequest) {
    return this.travel.listTrips(getAuthenticatedUser(request).id);
  }

  @Post('trips')
  createTrip(@Req() request: UserRequest, @Body() dto: CreateTripDto) {
    return this.travel.createTrip(getAuthenticatedUser(request).id, dto);
  }

  @Patch('trips/:id')
  updateTrip(@Req() request: UserRequest, @Param('id') id: string, @Body() dto: UpdateTripDto) {
    return this.travel.updateTrip(getAuthenticatedUser(request).id, id, dto);
  }

  @Delete('trips/:id')
  deleteTrip(@Req() request: UserRequest, @Param('id') id: string) {
    return this.travel.deleteTrip(getAuthenticatedUser(request).id, id);
  }

  @Delete('trips/client/:clientMutationId')
  deleteTripByClientMutationId(
    @Req() request: UserRequest,
    @Param('clientMutationId') clientMutationId: string,
  ) {
    return this.travel.deleteTripByClientMutationId(getAuthenticatedUser(request).id, clientMutationId);
  }

  @Get('expenses')
  expenses(@Req() request: UserRequest, @Query('tripId') tripId?: string) {
    return this.travel.listExpenses(getAuthenticatedUser(request).id, tripId);
  }

  @Post('expenses')
  createExpense(@Req() request: UserRequest, @Body() dto: CreateExpenseDto) {
    return this.travel.createExpense(getAuthenticatedUser(request).id, dto);
  }

  @Delete('expenses/:id')
  deleteExpense(@Req() request: UserRequest, @Param('id') id: string) {
    return this.travel.deleteExpense(getAuthenticatedUser(request).id, id);
  }

  @Delete('expenses/client/:clientMutationId')
  deleteExpenseByClientMutationId(
    @Req() request: UserRequest,
    @Param('clientMutationId') clientMutationId: string,
  ) {
    return this.travel.deleteExpenseByClientMutationId(getAuthenticatedUser(request).id, clientMutationId);
  }

  @Patch('expenses/:id')
  updateExpense(@Req() request: UserRequest, @Param('id') id: string, @Body() dto: CreateExpenseDto) {
    return this.travel.updateExpense(getAuthenticatedUser(request).id, id, dto);
  }

  @Get('places')
  places(@Req() request: UserRequest) {
    return this.travel.listSavedPlaces(getAuthenticatedUser(request).id);
  }

  @Post('places')
  createPlace(@Req() request: UserRequest, @Body() dto: CreateSavedPlaceDto) {
    return this.travel.createSavedPlace(getAuthenticatedUser(request).id, dto);
  }

  @Delete('places/:id')
  deletePlace(@Req() request: UserRequest, @Param('id') id: string) {
    return this.travel.deleteSavedPlace(getAuthenticatedUser(request).id, id);
  }

  @Delete('places/client/:clientMutationId')
  deletePlaceByClientMutationId(
    @Req() request: UserRequest,
    @Param('clientMutationId') clientMutationId: string,
  ) {
    return this.travel.deleteSavedPlaceByClientMutationId(getAuthenticatedUser(request).id, clientMutationId);
  }

  @Get('emergency-contacts')
  emergencyContacts(@Req() request: UserRequest) {
    return this.travel.listEmergencyContacts(getAuthenticatedUser(request).id);
  }

  @Post('emergency-contacts')
  createEmergencyContact(@Req() request: UserRequest, @Body() dto: CreateEmergencyContactDto) {
    return this.travel.createEmergencyContact(getAuthenticatedUser(request).id, dto);
  }

  @Patch('emergency-contacts/:id')
  updateEmergencyContact(
    @Req() request: UserRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateEmergencyContactDto,
  ) {
    return this.travel.updateEmergencyContact(getAuthenticatedUser(request).id, id, dto);
  }

  @Delete('emergency-contacts/:id')
  deleteEmergencyContact(@Req() request: UserRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.travel.deleteEmergencyContact(getAuthenticatedUser(request).id, id);
  }

  @Delete('emergency-contacts/client/:clientMutationId')
  deleteEmergencyContactByClientMutationId(
    @Req() request: UserRequest,
    @Param('clientMutationId') clientMutationId: string,
  ) {
    return this.travel.deleteEmergencyContactByClientMutationId(getAuthenticatedUser(request).id, clientMutationId);
  }

  @Get('journal-entries')
  journalEntries(@Req() request: UserRequest) {
    return this.travel.listJournalEntries(getAuthenticatedUser(request).id);
  }

  @Post('journal-entries')
  createJournalEntry(@Req() request: UserRequest, @Body() dto: CreateTravelJournalEntryDto) {
    return this.travel.createJournalEntry(getAuthenticatedUser(request).id, dto);
  }

  @Patch('journal-entries/:id')
  updateJournalEntry(
    @Req() request: UserRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTravelJournalEntryDto,
  ) {
    return this.travel.updateJournalEntry(getAuthenticatedUser(request).id, id, dto);
  }

  @Delete('journal-entries/:id')
  deleteJournalEntry(@Req() request: UserRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.travel.deleteJournalEntry(getAuthenticatedUser(request).id, id);
  }

  @Delete('journal-entries/client/:clientMutationId')
  deleteJournalEntryByClientMutationId(
    @Req() request: UserRequest,
    @Param('clientMutationId') clientMutationId: string,
  ) {
    return this.travel.deleteJournalEntryByClientMutationId(getAuthenticatedUser(request).id, clientMutationId);
  }
}
