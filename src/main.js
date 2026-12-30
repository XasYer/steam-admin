import { createApp } from 'vue'
import App from './App.vue'
import './base.css'
import './admin.css'

// Keep a single accessible table. Small screens show the same cells with their column labels.
function labelCells(table) {
  const names = [...table.querySelectorAll('thead th')].map(th => th.textContent)
  for (const row of table.querySelectorAll('tbody tr')) {
    for (const [i, cell] of [...row.cells].entries()) cell.dataset.label = names[i]
  }
}
createApp(App).directive('labels', { mounted: labelCells, updated: labelCells }).mount('#app')
