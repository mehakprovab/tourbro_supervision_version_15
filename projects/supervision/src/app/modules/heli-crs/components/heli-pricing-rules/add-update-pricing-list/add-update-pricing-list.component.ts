import { Component, OnDestroy, OnInit } from '@angular/core';
import {
  FormBuilder,
  FormControl,
  Validators
} from '@angular/forms';

import { Subscription } from 'rxjs';
import { Router } from '@angular/router';
import { SwalService } from 'projects/supervision/src/app/core/services/swal.service';
import { HeliCrsService } from '../../../heli-crs.service';

@Component({
  selector: 'app-add-update-pricing-list',
  templateUrl: './add-update-pricing-list.component.html',
  styleUrls: ['./add-update-pricing-list.component.scss']
})
export class AddUpdatePricingListComponent implements OnInit, OnDestroy {

  pricingForm: any;
  submitted = false;
  isEdit = false;
  schedulesLoading = false;
  private editingId: any = null;
  schedulesList: any[] = [];
  private schedulesSubscription?: Subscription;
  private editSubscription?: Subscription;
  operatorsList: any[] = [];
  routesList: any[] = [];

  constructor(
    private fb: FormBuilder,
    private swalService: SwalService,
    private heliCrsService: HeliCrsService,
    private router: Router
  ) { }

  ngOnInit() {

    this.createForm();
    this.getOperators();

    // EDIT MODE
    this.editSubscription = this.heliCrsService.getEditData.subscribe((resp: any) => {

      if (resp) {

        this.submitted = false;
        this.isEdit = true;
        this.editingId = resp.id;
        this.schedulesList = [];
        this.routesList = [];

        this.pricingForm.patchValue({

          operator_name: resp.operator_name,
          schedule: resp.schedule_id ?? resp.schedule ?? '',
          route_id: resp.route_id,
          base_fare: resp.base_fare,
          taxes: resp.taxes,
          effective_from: this.dateInputValue(resp.effective_from),
          effective_to: this.dateInputValue(resp.effective_to),
          status: resp.status == 1 || resp.status == "1"

        });
        this.getSchedules(true);

      } else {
        this.resetForm();
      }

    });

  }

  private dateInputValue(value: any): string {
    return typeof value === 'string' ? value.slice(0, 10) : '';
  }

  // ================= FORM =================

  createForm() {

    this.pricingForm = this.fb.group({

      operator_name: new FormControl('', [Validators.required]),
      schedule: new FormControl('', [Validators.required]),
      route_id: new FormControl('', [Validators.required]),

      base_fare: new FormControl('', [
        Validators.required,
        Validators.pattern("^[0-9]*$")
      ]),

      taxes: new FormControl('', [
        Validators.required,
        Validators.pattern("^[0-9]*$")
      ]),

      effective_from: new FormControl('', [Validators.required]),
      effective_to: new FormControl('', [Validators.required]),

      status: new FormControl(true)

    });

  }

  // ================= OPERATORS API =================

  getOperators() {

    const data = {
      topic: "listHeliOperator"
    };

    this.heliCrsService.fetch(data).subscribe((resp: any) => {

      if (resp.Status) {
        this.operatorsList = resp.data || [];
      } else {
        this.operatorsList = [];
      }

    });

  }

  onOperatorChange() {
    this.pricingForm.patchValue({ schedule: '', route_id: '' });
    this.schedulesList = [];
    this.routesList = [];
    this.getSchedules();
  }

  getSchedules(preserveSelection = false) {
    this.schedulesSubscription?.unsubscribe();
    this.schedulesLoading = false;
    const operatorName = this.pricingForm.get('operator_name').value;
    if (!operatorName) {
      return;
    }

    this.schedulesLoading = true;
    this.schedulesSubscription = this.heliCrsService.fetch({
      topic: "listHeliSchedule",
      0: { operator_name: operatorName }
    }).subscribe({
      next: (resp: any) => {
        this.schedulesLoading = false;
        const schedules = Array.isArray(resp.data) ? resp.data : resp.data?.data;
        this.schedulesList = resp.Status && Array.isArray(schedules)
          ? schedules.filter((schedule: any) => schedule.operator_name === operatorName)
          : [];
        if (preserveSelection) {
          this.onScheduleChange(true);
        }
      },
      error: () => {
        this.schedulesLoading = false;
        this.schedulesList = [];
        this.routesList = [];
        this.pricingForm.patchValue({ schedule: '', route_id: '' });
        this.swalService.alert.error("Unable to load helicopter schedules.");
      }
    });
  }

  onScheduleChange(preserveSelection = false) {
    const selectedSchedule = this.schedulesList.find(
      (schedule: any) => String(schedule.id) === String(this.pricingForm.get('schedule').value)
    );
    this.routesList = selectedSchedule && selectedSchedule.route_id != null
      ? [{
          id: selectedSchedule.route_id,
          route_name: selectedSchedule.route_name || selectedSchedule.route
        }]
      : [];

    const routeId = this.pricingForm.get('route_id').value;
    if (!preserveSelection || !this.routesList.some((route: any) => route.id == routeId)) {
      this.pricingForm.patchValue({ route_id: '' });
    }
    if (!selectedSchedule) {
      this.pricingForm.patchValue({ schedule: '' });
    }
  }

  ngOnDestroy() {
    this.schedulesSubscription?.unsubscribe();
    this.editSubscription?.unsubscribe();
  }

  // ================= SUBMIT =================

 onSubmit() {

  this.submitted = true;

  if (this.schedulesLoading) {
    return;
  }

  if (this.pricingForm.invalid) {
    this.pricingForm.markAllAsTouched();
    return;
  }

  const v = this.pricingForm.value;

  // GET SELECTED ROUTE OBJECT
  const selectedRoute = this.routesList.find(
    (x: any) => x.id == v.route_id
  );

  const payload: any = {

    operator_name: v.operator_name,
    schedule_id: v.schedule,
    route_id: v.route_id,

    // PASS ROUTE NAME ALSO
    route: selectedRoute
      ? (selectedRoute.route_name || selectedRoute.route)
      : '',

    base_fare: v.base_fare,
    taxes: v.taxes,
    effective_from: v.effective_from,
    effective_to: v.effective_to,

    status: v.status ? "1" : "0"

  };

  if (this.isEdit) {
    payload.id = this.editingId;
  }

  const data: any = [];
  data[0] = payload;

  data["topic"] = this.isEdit
    ? "updatePricingRule"
    : "addPricingRule";

  this.heliCrsService.create(data).subscribe(

    (resp: any) => {

      if (resp.Status && (resp.statusCode == 200 || resp.statusCode == 201)) {

        this.swalService.alert.success(
          this.isEdit
            ? "Pricing updated successfully"
            : "Pricing added successfully"
        );
        this.resetForm();
        this.heliCrsService.tabSwitch$.next('list_pricing_rules');

      } else {

        this.swalService.alert.error(resp.Message || "Something went wrong");

      }

    },

    () => {
      this.swalService.alert.error("Something went wrong");
    }

  );

}

  resetForm() {

    this.schedulesSubscription?.unsubscribe();
    this.schedulesList = [];
    this.routesList = [];
    this.submitted = false;
    this.isEdit = false;
    this.editingId = null;
    this.schedulesLoading = false;

    this.pricingForm.reset({
      operator_name: '',
      schedule: '',
      route_id: '',
      status: true
    });

  }

}