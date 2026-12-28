import type { Directive } from "vue";

export type FormFieldAttrs = {
  id: string;
  name: string;
  autocomplete: string;
};

/** Naive 内层原生控件要靠 input-props / 本属性才能带上 id、name */
export function formField(id: string, autocomplete = "off"): FormFieldAttrs {
  return { id, name: id, autocomplete };
}

function stampInnerFields(root: HTMLElement, attrs: FormFieldAttrs) {
  const nodes = root.querySelectorAll("input, textarea, select");
  nodes.forEach((node, index) => {
    if (!(node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement || node instanceof HTMLSelectElement)) {
      return;
    }
    const id = index === 0 ? attrs.id : `${attrs.id}-${index}`;
    node.id = id;
    node.name = id;
    node.setAttribute("autocomplete", attrs.autocomplete);
  });
}

/** DatePicker / TimePicker / ColorPicker 不透传 input-props，挂到根上写内层控件 */
export const vStampField: Directive<HTMLElement, FormFieldAttrs> = {
  mounted(el, binding) {
    stampInnerFields(el, binding.value);
  },
  updated(el, binding) {
    stampInnerFields(el, binding.value);
  },
};
