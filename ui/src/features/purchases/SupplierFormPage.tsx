import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Link, useNavigate, useParams } from "react-router";
import type { z } from "zod";
import {
  checkGstin,
  INDIAN_STATES,
  SUPPLIER_GST_TYPE_LABELS,
  SUPPLIER_GST_TYPES,
  supplierCreateSchema,
} from "@erp-software/shared";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/Controls";
import { Checkbox, Field, FormGrid, Input, Select, Textarea } from "@/components/ui/Field";
import { ErrorBanner, Skeleton } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import type { SupplierDetail } from "@/lib/types";
import { applyServerErrors, errorMessage } from "@/lib/utils";
import { useSaveSupplier, useSupplier } from "./api";

type FormInput = z.input<typeof supplierCreateSchema>;
type FormOutput = z.output<typeof supplierCreateSchema>;

const emptyForm: FormInput = {
  name: "",
  gstType: "REGULAR",
  gstin: "",
  stateCode: "",
  contactPerson: "",
  mobile: "",
  phone: "",
  email: "",
  address: "",
  city: "",
  pincode: "",
  paymentTermsDays: "30",
  notes: "",
  isActive: true,
};

const toForm = (s: SupplierDetail): FormInput => ({
  name: s.name,
  gstType: s.gstType,
  gstin: s.gstin ?? "",
  stateCode: s.stateCode,
  contactPerson: s.contactPerson ?? "",
  mobile: s.mobile ?? "",
  phone: s.phone ?? "",
  email: s.email ?? "",
  address: s.address ?? "",
  city: s.city ?? "",
  pincode: s.pincode ?? "",
  paymentTermsDays: String(s.paymentTermsDays),
  notes: s.notes ?? "",
  isActive: s.isActive,
});

export function SupplierFormPage() {
  const { id } = useParams();
  const editing = Boolean(id);
  const navigate = useNavigate();
  const toast = useToast();
  const existing = useSupplier(id);
  const save = useSaveSupplier(id);

  const {
    register,
    handleSubmit,
    reset,
    setError,
    setValue,
    watch,
    formState: { errors, isDirty },
  } = useForm<FormInput, unknown, FormOutput>({
    resolver: zodResolver(supplierCreateSchema),
    defaultValues: emptyForm,
  });

  useEffect(() => {
    if (existing.data) reset(toForm(existing.data));
  }, [existing.data, reset]);

  // A valid GSTIN fills in the state (its first two digits).
  const gstin = watch("gstin");
  const gstType = watch("gstType");
  // Checked once all 15 characters are typed.
  const check = gstin && gstin.trim().length === 15 ? checkGstin(gstin) : null;
  const gstinState = check?.valid ? check.stateCode : null;
  useEffect(() => {
    if (gstinState) setValue("stateCode", gstinState, { shouldDirty: true });
  }, [gstinState, setValue]);

  const onSubmit = handleSubmit(async (values) => {
    try {
      const supplier = await save.mutateAsync(values);
      toast({ message: editing ? "Supplier updated" : `${supplier.name} added` });
      navigate(`/purchases/suppliers/${supplier.id}`);
    } catch (err) {
      const message = applyServerErrors(err, setError);
      if (message) toast({ message, tone: "error" });
    }
  });

  if (editing && existing.isPending) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-96 w-full rounded-card" />
      </div>
    );
  }
  if (editing && existing.error) {
    return (
      <ErrorBanner
        title="Couldn't load this supplier"
        message={errorMessage(existing.error)}
        onRetry={() => existing.refetch()}
      />
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate>
      <PageHeader
        breadcrumb={
          <>
            <Link to="/purchases/suppliers" className="hover:text-navy-700">
              Suppliers
            </Link>{" "}
            / {editing ? "Edit" : "New"}
          </>
        }
        title={editing ? `Edit ${existing.data?.name ?? "supplier"}` : "New supplier"}
      />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-6">
          <Card>
            <CardHeader
              title="GST"
              subtitle="A supplier from another state charges IGST; from your state, CGST + SGST."
            />
            <CardBody>
              <FormGrid>
                <Field label="Supplier name" required error={errors.name?.message} className="sm:col-span-2">
                  {(p) => <Input {...p} autoFocus={!editing} {...register("name")} />}
                </Field>
                <Field label="GST registration" error={errors.gstType?.message}>
                  {(p) => (
                    <Select {...p} {...register("gstType")}>
                      {SUPPLIER_GST_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {SUPPLIER_GST_TYPE_LABELS[t]}
                        </option>
                      ))}
                    </Select>
                  )}
                </Field>
                <Field
                  label="GSTIN"
                  required={gstType !== "UNREGISTERED"}
                  error={errors.gstin?.message ?? (check && !check.valid ? check.reason : undefined)}
                  helper={check?.valid ? "GSTIN looks right." : "15 characters, from the supplier's bill."}
                >
                  {(p) => (
                    <Input
                      {...p}
                      className="uppercase"
                      maxLength={15}
                      placeholder="32AAAAA0000A1Z5"
                      disabled={gstType === "UNREGISTERED"}
                      {...register("gstin")}
                    />
                  )}
                </Field>
                <Field
                  label="State"
                  required
                  error={errors.stateCode?.message}
                  helper={check?.valid ? "Taken from the GSTIN." : undefined}
                >
                  {(p) => (
                    <Select {...p} {...register("stateCode")}>
                      <option value="">Choose the state</option>
                      {INDIAN_STATES.map((s) => (
                        <option key={s.code} value={s.code}>
                          {s.code} · {s.name}
                        </option>
                      ))}
                    </Select>
                  )}
                </Field>
              </FormGrid>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Contact" />
            <CardBody>
              <FormGrid>
                <Field label="Contact person" error={errors.contactPerson?.message}>
                  {(p) => <Input {...p} {...register("contactPerson")} />}
                </Field>
                <Field label="Mobile" error={errors.mobile?.message}>
                  {(p) => <Input {...p} inputMode="tel" placeholder="98470 12345" {...register("mobile")} />}
                </Field>
                <Field label="Phone" error={errors.phone?.message}>
                  {(p) => <Input {...p} inputMode="tel" {...register("phone")} />}
                </Field>
                <Field label="Email" error={errors.email?.message}>
                  {(p) => <Input {...p} type="email" {...register("email")} />}
                </Field>
                <Field label="Address" error={errors.address?.message} className="sm:col-span-2">
                  {(p) => <Input {...p} {...register("address")} />}
                </Field>
                <Field label="City" error={errors.city?.message}>
                  {(p) => <Input {...p} {...register("city")} />}
                </Field>
                <Field label="PIN code" error={errors.pincode?.message}>
                  {(p) => <Input {...p} inputMode="numeric" maxLength={6} {...register("pincode")} />}
                </Field>
              </FormGrid>
            </CardBody>
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader title="Payment" />
            <CardBody className="space-y-4">
              <Field
                label="Pay bills within"
                error={errors.paymentTermsDays?.message}
                helper="A bill is overdue after this many days from its date."
              >
                {(p) => (
                  <Input
                    {...p}
                    type="number"
                    min={0}
                    max={365}
                    align="right"
                    suffix="days"
                    {...register("paymentTermsDays")}
                  />
                )}
              </Field>
              <Checkbox
                label="Active"
                description="Inactive suppliers can't get new bills or orders."
                {...register("isActive")}
              />
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Notes" />
            <CardBody>
              <Field label="Internal notes" error={errors.notes?.message}>
                {(p) => <Textarea {...p} rows={4} {...register("notes")} />}
              </Field>
            </CardBody>
          </Card>
        </div>
      </div>

      <div className="mt-6 flex justify-end gap-3 border-t border-border pt-5">
        <Button
          variant="ghost"
          onClick={() => navigate(editing ? `/purchases/suppliers/${id}` : "/purchases/suppliers")}
        >
          Cancel
        </Button>
        <Button type="submit" loading={save.isPending} loadingText="Saving…" disabled={editing && !isDirty}>
          {editing ? "Save changes" : "Save supplier"}
        </Button>
      </div>
    </form>
  );
}
